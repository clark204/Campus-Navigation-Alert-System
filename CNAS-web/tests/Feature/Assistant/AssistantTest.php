<?php

namespace Tests\Feature\Assistant;

use App\Enums\RoomType;
use App\Enums\UserRole;
use App\Enums\Weekday;
use App\Models\AcademicTerm;
use App\Models\Alert;
use App\Models\AssistantLog;
use App\Models\ClassSchedule;
use App\Models\Concern;
use App\Models\EmergencyContact;
use App\Models\Room;
use App\Models\User;
use App\Services\Assistant\Assistant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * "Ask TCC NAV" (docs/assistant.md): the gateway is always faked (Http::fake), so these tests never call Repohive.
 */
class AssistantTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'test-secret-gateway-key-123';

    private const URL = 'https://gateway.test/api/ai/chat';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'assistant.enabled' => true,
            'assistant.gateway.key' => self::KEY,
            'assistant.gateway.url' => self::URL,
        ]);
    }

    /**
     * The gateway answers with these texts, in order (step 1 is the router's JSON, step 2 the written reply).
     */
    private function gatewayReplies(string ...$texts): void
    {
        $sequence = Http::sequence();
        foreach ($texts as $text) {
            $sequence->push([
                'success' => true,
                'message' => $text,
                'model' => 'test-model',
                'usage' => ['prompt_tokens' => 100, 'completion_tokens' => 20, 'total_tokens' => 120, 'estimated_cost' => 0.0005],
            ]);
        }

        Http::fake([self::URL => $sequence]);
    }

    private function routeTo(string $intent, array $args = []): string
    {
        return json_encode(['intent' => $intent, 'args' => (object) $args]);
    }

    private function student(): User
    {
        return User::factory()->create(['role' => UserRole::Student]);
    }

    private function ask(User $user, string $message = 'Hello?'): TestResponse
    {
        Sanctum::actingAs($user);

        return $this->postJson(route('api.assistant.messages.store'), ['message' => $message]);
    }

    public function test_turned_off_it_is_gone_everywhere(): void
    {
        config(['assistant.enabled' => false]);
        Http::fake();
        $student = $this->student();

        $this->actingAs($student)->getJson(route('assistant.show'))->assertNotFound();
        $this->actingAs($student)->postJson(route('assistant.messages.store'), ['message' => 'Hi'])->assertNotFound();
        $this->actingAs($student)->get(route('student.dashboard'))->assertOk()->assertDontSee('data-assistant', false);

        Sanctum::actingAs($student);
        $this->getJson(route('api.assistant.show'))->assertNotFound();
        $this->postJson(route('api.assistant.messages.store'), ['message' => 'Hi'])->assertNotFound();
        $this->getJson(route('api.me'))->assertJsonPath('assistant', false);

        Http::assertNothingSent();
    }

    public function test_turned_on_the_portal_shows_the_button_and_the_app_gets_the_flag(): void
    {
        $student = $this->student();

        $this->actingAs($student)->get(route('student.dashboard'))->assertOk()->assertSee('data-assistant', false);

        Sanctum::actingAs($student);
        $this->getJson(route('api.me'))->assertJsonPath('assistant', true);
        $this->getJson(route('api.assistant.show'))->assertOk()
            ->assertJsonPath('data.suggestions.0', 'Where’s my next class?')
            ->assertJsonPath('data.max_length', 500);
    }

    public function test_the_admin_and_guests_cant_use_it(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $this->actingAs($admin)->getJson(route('assistant.show'))->assertNotFound();
        auth()->logout();
        $this->getJson(route('api.assistant.show'))->assertUnauthorized();
    }

    public function test_next_class_is_the_users_own_with_a_route_to_the_room(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-30 07:00', 'Asia/Manila')); // a Monday
        AcademicTerm::factory()->current()->create();
        $room = Room::factory()->create(['name' => 'NEE 201', 'floor' => 2]);
        $student = $this->student();
        $other = $this->student();
        ClassSchedule::factory()->for($student)->at(Weekday::Mon, '08:00', '09:30')->create(['subject' => 'IT 119', 'room_text' => 'NEE 201']);
        ClassSchedule::factory()->for($other)->at(Weekday::Mon, '07:30', '09:00')->create(['subject' => 'SECRET 999', 'room_text' => 'NEE 201']);
        $this->gatewayReplies($this->routeTo('next_class'), 'Your next class is IT 119 at 8:00 in NEE 201.');

        $this->ask($student, 'Where’s my next class?')
            ->assertOk()
            ->assertJsonPath('data.intent', 'next_class')
            ->assertJsonPath('data.reply', 'Your next class is IT 119 at 8:00 in NEE 201.')
            ->assertJsonPath('data.cards.0.class.subject', 'IT 119')
            ->assertJsonPath('data.actions.0', ['type' => 'route', 'label' => 'Show route', 'room' => $room->code, 'name' => 'NEE 201'])
            ->assertDontSee('SECRET 999');

        // The facts the model writes from are this student's alone.
        Http::assertSent(fn (ClientRequest $request) => str_contains((string) $request['knowledge'], 'IT 119')
            && ! str_contains((string) $request['knowledge'], 'SECRET 999'));
        Http::assertSentCount(2);
    }

    public function test_next_class_uses_a_teachers_classes_and_tells_staff_they_have_none(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-30 07:00', 'Asia/Manila'));
        AcademicTerm::factory()->current()->create();
        $teacher = User::factory()->create(['role' => UserRole::Faculty]);
        ClassSchedule::factory()->for($teacher)->at(Weekday::Mon, '10:00', '11:00')->create(['subject' => 'IT 201']);
        $this->gatewayReplies($this->routeTo('next_class'), 'You teach IT 201 today at 10:00.', $this->routeTo('next_class'));

        $this->ask($teacher)->assertOk()->assertJsonPath('data.cards.0.class.subject', 'IT 201');

        $staff = User::factory()->create(['role' => UserRole::Staff]);

        $this->ask($staff)->assertOk()
            ->assertJsonPath('data.reply', fn (string $reply) => str_starts_with($reply, 'Staff accounts don’t have a class schedule'))
            ->assertJsonPath('data.cards', []);
    }

    public function test_find_place_returns_rooms_with_show_route(): void
    {
        $registrar = Room::factory()->create(['name' => 'Registrar’s Office', 'type' => RoomType::Office]);
        Room::factory()->create(['name' => 'ComLab 2', 'type' => RoomType::Lab]);
        $cr = Room::factory()->create(['name' => 'CR Male', 'type' => RoomType::Cr]);
        $this->gatewayReplies(
            $this->routeTo('find_place', ['query' => 'Registrar']), 'The Registrar’s Office is on the ground floor. Tap Show route.',
            $this->routeTo('find_place', ['query' => 'CR']), 'The nearest comfort room is CR Male.',
        );
        $student = $this->student();

        $this->ask($student, 'Where is the Registrar?')->assertOk()
            ->assertJsonPath('data.actions.0.room', $registrar->code)
            ->assertJsonCount(1, 'data.actions');

        $this->ask($student, 'asa ang cr?')->assertOk()->assertJsonPath('data.actions.0.room', $cr->code);
    }

    public function test_the_active_alert_is_the_official_text_and_never_rewritten(): void
    {
        $alert = Alert::factory()->create([
            'title' => 'Fire at the NEE Building',
            'message' => 'Smoke on the 2nd floor.',
            'what_to_do' => 'Leave by the nearest stairs. Do not use the elevator.',
            'instructions' => 'Gather at the open field.',
        ]);
        EmergencyContact::factory()->create(['name' => 'Campus security', 'phone' => '0917 123 4567']);
        $this->gatewayReplies($this->routeTo('active_alert'), 'IGNORED: a model rewrite that must never be shown.');

        $this->ask($this->student(), 'Is there an alert?')->assertOk()
            ->assertJsonPath('data.reply', 'This is the official alert from TCC. Follow its instructions exactly as written.')
            ->assertJsonPath('data.cards.0.type', 'alert')
            ->assertJsonPath('data.cards.0.alert.title', $alert->title)
            ->assertJsonPath('data.cards.0.alert.message', $alert->message)
            ->assertJsonPath('data.cards.0.alert.what_to_do', 'Leave by the nearest stairs. Do not use the elevator.')
            ->assertJsonPath('data.cards.0.alert.instructions', 'Gather at the open field.')
            ->assertJsonPath('data.cards.1.contacts.0.name', 'Campus security')
            ->assertJsonPath('data.alert.id', $alert->id)
            ->assertDontSee('IGNORED');

        // Only the router was asked: the alert never goes through the model.
        Http::assertSentCount(1);
    }

    public function test_emergency_words_never_get_a_model_written_answer(): void
    {
        EmergencyContact::factory()->create(['name' => 'School clinic', 'phone' => '0917 000 1111']);
        $this->gatewayReplies($this->routeTo('answer'), 'IGNORED: run outside and…');

        $this->ask($this->student(), 'There is a fire near the canteen, what do I do?')->assertOk()
            ->assertJsonPath('data.intent', 'emergency_contacts')
            ->assertJsonPath('data.cards.0.contacts.0.name', 'School clinic')
            ->assertDontSee('IGNORED');

        Http::assertSentCount(1);
    }

    public function test_off_topic_questions_are_refused(): void
    {
        $this->gatewayReplies($this->routeTo('off_topic'), 'IGNORED: here is your essay…');

        $this->ask($this->student(), 'Write my essay about climate change')->assertOk()
            ->assertJsonPath('data.intent', 'off_topic')
            ->assertJsonPath('data.reply', Assistant::REFUSAL)
            ->assertJsonPath('data.actions', []);

        Http::assertSentCount(1);
    }

    public function test_an_unknown_intent_is_treated_as_a_general_question_from_our_own_facts(): void
    {
        $this->gatewayReplies('{"intent": "run_sql", "args": {"user_id": 1}}', 'I’m not sure. Please ask in Help & contact.');

        $this->ask($this->student(), 'What is TCC NAV?')->assertOk()
            ->assertJsonPath('data.intent', 'answer')
            ->assertJsonPath('data.actions.0.page', 'help');
    }

    public function test_a_concern_is_only_a_draft_until_the_user_sends_it(): void
    {
        Notification::fake();
        Room::factory()->create(['name' => 'NEE 201']);
        $student = $this->student();
        $this->gatewayReplies($this->routeTo('draft_concern', ['topic' => 'map', 'place' => 'NEE 201', 'description' => 'The aircon is broken and very loud.']));

        $draft = $this->ask($student, 'The aircon in NEE 201 is broken')->assertOk()
            ->assertJsonPath('data.cards.0.type', 'concern_draft')
            ->assertJsonPath('data.cards.0.draft.topic', 'map')
            ->assertJsonPath('data.cards.0.draft.place', fn (string $place) => str_starts_with($place, 'NEE 201, '))
            ->json('data.cards.0.draft');

        $this->assertSame(0, Concern::count());
        Notification::assertNothingSent();
        // The kept conversation doesn't point at a card that is gone after a reload.
        $this->getJson(route('api.assistant.show'))->assertJsonPath('data.history.1.content', Assistant::DRAFT_HISTORY);

        // "Send" on the card: the existing endpoint, which the client calls only after the tap.
        $this->postJson(route('api.concerns.store'), ['topic' => $draft['topic'], 'message' => $draft['message']])->assertCreated();
        $this->assertSame(1, Concern::count());
    }

    public function test_questions_are_limited_per_minute_and_per_day(): void
    {
        config(['assistant.per_day' => 7]);
        $student = $this->student();
        $this->gatewayReplies(...array_fill(0, 20, $this->routeTo('off_topic')));

        foreach (range(1, 5) as $ignored) {
            $this->ask($student)->assertOk();
        }
        $this->ask($student)->assertTooManyRequests()->assertJsonPath('limit', 'minute')
            ->assertJsonPath('message', 'You’re asking quickly. Wait a minute, then try again.');

        $this->travel(2)->minutes();
        $this->ask($student)->assertOk();
        $this->ask($student)->assertOk();
        $this->ask($student)->assertTooManyRequests()->assertJsonPath('limit', 'day');

        // Someone else still has their own allowance.
        $this->ask($this->student())->assertOk();
    }

    public function test_questions_over_the_length_limit_are_refused_before_any_call(): void
    {
        Http::fake();

        $this->ask($this->student(), str_repeat('a', 501))->assertUnprocessable()->assertJsonValidationErrors('message');

        Http::assertNothingSent();
    }

    public function test_the_key_is_only_sent_to_the_gateway_and_never_back_to_a_client(): void
    {
        $student = $this->student();
        $this->gatewayReplies($this->routeTo('find_place', ['query' => 'Library']));

        $this->ask($student)->assertOk()->assertDontSee(self::KEY);
        $this->getJson(route('api.assistant.show'))->assertDontSee(self::KEY);
        $this->getJson(route('api.me'))->assertDontSee(self::KEY);
        $this->actingAs($student)->get(route('student.dashboard'))->assertDontSee(self::KEY);

        Http::assertSent(fn (ClientRequest $request) => $request->hasHeader('Authorization', 'Bearer '.self::KEY) && $request->url() === self::URL);
    }

    public function test_a_failing_gateway_gives_a_friendly_error_and_is_logged(): void
    {
        Http::fake([self::URL => Http::response(['success' => false, 'error' => 'Invalid key '.self::KEY], 500)]);

        $this->ask($this->student())
            ->assertStatus(503)
            ->assertJsonPath('message', 'Ask TCC NAV can’t answer right now. Please try again in a moment, or use Help & contact.')
            ->assertDontSee(self::KEY);

        $this->assertDatabaseHas('assistant_logs', ['success' => false, 'error' => 'gateway_500']);
    }

    public function test_a_timeout_gives_a_friendly_error(): void
    {
        Http::fake([self::URL => fn () => throw new ConnectionException('cURL error 28: Operation timed out')]);

        $this->ask($this->student())->assertStatus(503);

        $this->assertDatabaseHas('assistant_logs', ['success' => false, 'error' => 'timeout']);
    }

    public function test_each_question_is_logged_without_its_text(): void
    {
        $student = $this->student();
        Room::factory()->create(['name' => 'Library']);
        $this->gatewayReplies($this->routeTo('find_place', ['query' => 'Library']), 'The Library is on the ground floor.');

        $this->ask($student, 'Where is the Library, my secret question?')->assertOk();

        $log = AssistantLog::sole();
        $this->assertSame([$student->id, 'student', 'find_place', true, 240, 40, 200], [
            $log->user_id, $log->role, $log->intent, $log->success, $log->total_tokens, $log->completion_tokens, $log->prompt_tokens,
        ]);
        $this->assertEqualsWithDelta(0.001, $log->estimated_cost, 0.000001);
        $this->assertStringNotContainsString('secret question', json_encode($log->getAttributes()));
    }

    public function test_the_conversation_is_kept_encrypted_sent_as_context_and_can_be_cleared(): void
    {
        $student = $this->student();
        $this->gatewayReplies($this->routeTo('off_topic'), $this->routeTo('off_topic'));

        $this->ask($student, 'First question about pizza');
        $this->ask($student, 'Second one');

        Http::assertSent(fn (ClientRequest $request) => ($request['messages'][0]['content'] ?? null) === 'First question about pizza');
        $this->getJson(route('api.assistant.show'))->assertJsonCount(4, 'data.history')
            ->assertJsonPath('data.history.0', ['role' => 'user', 'content' => 'First question about pizza']);
        $this->assertStringNotContainsString('pizza', (string) Cache::get('assistant.history.'.$student->id));

        $this->deleteJson(route('api.assistant.history.destroy'))->assertOk();
        $this->getJson(route('api.assistant.show'))->assertJsonPath('data.history', []);
    }

    public function test_the_admin_sees_use_and_cost_per_day_but_never_the_key(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->gatewayReplies($this->routeTo('find_place', ['query' => 'Library']), $this->routeTo('off_topic'));
        $student = $this->student();
        $this->ask($student, 'Where is the Library?');
        $this->ask($student, 'Tell me a joke');

        $this->actingAs($admin)->get(route('admin.settings', ['tab' => 'assistant']))
            ->assertOk()
            ->assertSee('Ask TCC NAV')
            ->assertSeeInOrder(['data-assistant-state', 'On'], escape: false)
            ->assertSee('On, 2 questions today')
            ->assertSee('2 questions, none failed, 240 tokens')
            ->assertSee('Finding a place')
            ->assertSee('Refused (off topic)')
            ->assertDontSee(self::KEY)
            ->assertDontSee('Tell me a joke');
    }

    public function test_the_web_panel_uses_the_same_endpoint_with_the_session(): void
    {
        $student = $this->student();
        $this->gatewayReplies($this->routeTo('off_topic'));

        $this->actingAs($student)->postJson(route('assistant.messages.store'), ['message' => 'Tell me a joke'])
            ->assertOk()->assertJsonPath('data.reply', Assistant::REFUSAL);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }
}
