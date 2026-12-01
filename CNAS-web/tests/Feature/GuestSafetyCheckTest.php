<?php

namespace Tests\Feature;

use App\Enums\AlertLogAction;
use App\Enums\AlertSeverity;
use App\Enums\AlertType;
use App\Enums\SafetyStatus;
use App\Enums\UserRole;
use App\Jobs\SendAdminReportPush;
use App\Jobs\SendHelpUpdatePush;
use App\Models\Alert;
use App\Models\SafetyCheck;
use App\Models\User;
use App\Services\ExpoPush;
use App\Services\SafetyAnswerer;
use Database\Seeders\CampusMapSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Guests (no account) answer "I'm safe" and "I need help" on the website (docs/alerts.md): known by a key in their
 * session, shown to the admins as "Guest 1", refused only when their browser puts them outside the campus.
 */
class GuestSafetyCheckTest extends TestCase
{
    use RefreshDatabase;

    /** Inside the real campus (the Library). */
    private const ON_CAMPUS = ['latitude' => 8.5409326, 'longitude' => 124.7483871, 'accuracy' => 14.6];

    /** Cagayan de Oro, far from Tagoloan. */
    private const OFF_CAMPUS = ['latitude' => 8.4542, 'longitude' => 124.6319, 'accuracy' => 20];

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        Http::preventStrayRequests();
        $this->seed(CampusMapSeeder::class);
        $this->admin = User::factory()->create(['role' => UserRole::Admin, 'first_name' => 'Rita', 'last_name' => 'Reyes']);
    }

    private function emergency(): Alert
    {
        return Alert::send(['type' => AlertType::Fire, ...AlertType::Fire->template(), 'severity' => AlertSeverity::Emergency, 'is_drill' => false], $this->admin);
    }

    public function test_guests_mark_themselves_safe_and_are_numbered_per_alert(): void
    {
        $alert = $this->emergency();

        $this->postJson(route('alerts.safe', $alert), self::ON_CAMPUS)->assertOk()->assertExactJson(['status' => 'safe']);
        // The same browser again: still one answer.
        $this->postJson(route('alerts.safe', $alert))->assertOk();

        $first = SafetyCheck::sole();
        $this->assertNull($first->user_id);
        $this->assertSame(hash('sha256', session(SafetyAnswerer::SESSION_KEY)), $first->guest_key);
        $this->assertSame('Guest 1', $first->displayName());
        $this->assertSame(SafetyStatus::Safe, $first->status);

        // Another browser is another guest.
        $this->flushSession();
        $this->postJson(route('alerts.safe', $alert))->assertOk();

        $this->assertSame([1, 2], SafetyCheck::orderBy('id')->pluck('guest_number')->all());
    }

    public function test_a_guest_outside_the_campus_is_refused_but_one_without_a_location_is_not(): void
    {
        $alert = $this->emergency();

        $this->postJson(route('alerts.safe', $alert), self::OFF_CAMPUS)
            ->assertUnprocessable()
            ->assertJsonPath('message', SafetyAnswerer::OFF_CAMPUS_MESSAGE);
        $this->postJson(route('alerts.help', $alert), ['note' => 'Help', ...self::OFF_CAMPUS])
            ->assertUnprocessable()
            ->assertJsonPath('message', SafetyAnswerer::OFF_CAMPUS_MESSAGE);
        $this->assertDatabaseEmpty('safety_checks');

        // Location denied: someone in danger is never stuck.
        $this->postJson(route('alerts.help', $alert), ['note' => 'Gym'])->assertOk();
        $this->assertSame(SafetyStatus::NeedHelp, SafetyCheck::sole()->status);
    }

    public function test_accounts_are_not_checked_for_the_campus(): void
    {
        $alert = $this->emergency();

        $this->actingAs(User::factory()->create(['role' => UserRole::Student]))
            ->postJson(route('alerts.help', $alert), self::OFF_CAMPUS)
            ->assertOk();
    }

    public function test_a_guests_help_request_checks_in_from_the_same_browser_only(): void
    {
        $alert = $this->emergency();

        $this->postJson(route('alerts.help', $alert), ['note' => 'Stuck in the gym', ...self::ON_CAMPUS])
            ->assertOk()
            ->assertJsonPath('help.status', 'new');
        Queue::assertPushed(SendAdminReportPush::class);

        $this->postJson(route('alerts.help.ping', $alert), self::ON_CAMPUS)->assertOk()->assertJsonPath('help.status', 'new');

        $this->flushSession();
        $this->postJson(route('alerts.help.ping', $alert), self::ON_CAMPUS)->assertConflict()->assertJsonPath('help', null);
    }

    public function test_admins_see_and_handle_a_guest_request(): void
    {
        $alert = $this->emergency();
        $this->postJson(route('alerts.safe', $alert));
        $this->postJson(route('alerts.help', $alert), ['note' => 'Stuck in the gym'])->assertOk();
        $check = SafetyCheck::sole();

        $this->actingAs($this->admin)->get(route('admin.alerts.index'))
            ->assertOk()
            ->assertSee('Guests (no account):')
            ->assertSee('Guest 1')
            ->assertSee('A guest with no account: check the note.');

        $this->actingAs($this->admin)->postJson(route('admin.alerts.help.respond', [$alert, $check]))->assertOk();
        // A guest has no phone: the push job sends nothing (Http::preventStrayRequests would throw).
        (new SendHelpUpdatePush($check->fresh()))->handle(app(ExpoPush::class));
        $this->assertSame('Guest 1', $alert->logs()->where('action', AlertLogAction::HelpResponding)->value('detail'));

        Sanctum::actingAs($this->admin);
        $this->getJson(route('api.alerts.safety', $alert))
            ->assertOk()
            ->assertJsonPath('guests', ['safe' => 0, 'need_help' => 1])
            ->assertJsonPath('people.0.name', 'Guest 1')
            ->assertJsonPath('help_requests.0.name', 'Guest 1')
            ->assertJsonPath('help_requests.0.role', 'Guest (no account)');
    }

    public function test_a_guest_sees_their_answer_when_the_page_reloads(): void
    {
        $alert = $this->emergency();
        $this->postJson(route('alerts.safe', $alert));

        $this->get(route('landing'))->assertSee('data-marked disabled', false);
    }
}
