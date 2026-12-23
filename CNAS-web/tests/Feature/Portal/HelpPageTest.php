<?php

namespace Tests\Feature\Portal;

use App\Enums\ConcernTopic;
use App\Enums\UserRole;
use App\Http\Controllers\Portal\HelpController;
use App\Http\Requests\StoreConcernRequest;
use App\Models\Concern;
use App\Models\ConcernReply;
use App\Models\EmergencyContact;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

/**
 * The portal's Help & contact page: the concern form, the user's own messages with their status, and the
 * administrator's contact details and emergency numbers. Sending is Tests\Feature\ConcernTest.
 */
class HelpPageTest extends TestCase
{
    use RefreshDatabase;

    public function test_guests_are_sent_to_sign_in(): void
    {
        $this->get(route('student.help'))->assertRedirect(route('login'));
    }

    #[TestWith([UserRole::Student, 'faculty.help'])]
    #[TestWith([UserRole::Faculty, 'student.help'])]
    #[TestWith([UserRole::Admin, 'student.help'])]
    public function test_users_are_forbidden_from_another_portals_help_page(UserRole $role, string $route): void
    {
        $this->actingAs(User::factory()->create(['role' => $role]))->get(route($route))->assertForbidden();
    }

    public function test_staff_open_the_faculty_help_page_and_the_sidebar_marks_it(): void
    {
        $html = $this->actingAs(User::factory()->create(['role' => UserRole::Staff]))
            ->get(route('faculty.help'))
            ->assertOk()
            ->getContent();

        $this->assertMatchesRegularExpression('/<a href="'.preg_quote(route('faculty.help'), '/').'"\s+aria-current="page"/', $html);
    }

    public function test_the_form_sends_to_the_inbox_and_preselects_the_topic_from_the_link(): void
    {
        $this->actingAs(User::factory()->create(['role' => UserRole::Student, 'email' => 'juan@tcc.edu.ph']))
            ->get(route('student.help', ['topic' => 'account']))
            ->assertOk()
            ->assertSeeInOrder(['action="'.route('concerns.store').'"', 'Send a concern or suggestion', 'The administrator replies to', 'juan@tcc.edu.ph'], false)
            ->assertSee('value="account" required class="peer sr-only" checked', false)
            ->assertDontSee('value="map" required class="peer sr-only" checked', false);
    }

    #[TestWith([UserRole::Student, 'student', 'Open My schedule'])]
    #[TestWith([UserRole::Faculty, 'faculty', 'Open My classes'])]
    #[TestWith([UserRole::Staff, 'faculty', null])]
    public function test_the_topic_tips_link_to_the_users_own_pages(UserRole $role, string $portal, ?string $classes): void
    {
        $page = $this->actingAs(User::factory()->create(['role' => $role]))
            ->get(route("{$portal}.help"))
            ->assertOk()
            ->assertSee('href="'.route("{$portal}.settings", ['tab' => 'my-account']).'"', false)
            ->assertSee('href="'.route("{$portal}.settings", ['tab' => 'alerts']).'"', false)
            ->assertSee('Open Campus map');

        $classes ? $page->assertSee($classes) : $page->assertDontSee('Open My classes')->assertDontSee('Open My schedule');
    }

    public function test_staff_are_not_asked_about_a_class_schedule(): void
    {
        $this->actingAs(User::factory()->create(['role' => UserRole::Staff]))
            ->get(route('faculty.help', ['topic' => 'schedule']))
            ->assertOk()
            ->assertSee('value="map"', false)
            ->assertDontSee('value="schedule"', false)
            ->assertDontSee('My class schedule');

        $this->actingAs(User::factory()->create(['role' => UserRole::Faculty]))
            ->get(route('faculty.help'))
            ->assertSee('value="schedule"', false);
    }

    public function test_the_page_gets_the_servers_own_error_words(): void
    {
        $this->actingAs(User::factory()->create(['role' => UserRole::Student]))
            ->get(route('student.help'))
            ->assertSee('data-words="'.e(json_encode((new StoreConcernRequest)->messages())).'"', false);
    }

    public function test_a_long_message_can_be_opened_and_the_replies_follow_it(): void
    {
        $student = User::factory()->create(['role' => UserRole::Student]);
        $long = Concern::factory()->for($student)->create(['message' => str_repeat('A long story. ', 30)]);
        $short = Concern::factory()->for($student)->create(['message' => 'ComLab 3 pin is off.']);
        ConcernReply::factory()->for($short)->create(['message' => 'We moved the pin.']);

        $this->actingAs($student)
            ->get(route('student.help'))
            ->assertSee('<details id="concern-'.$long->id.'-all">', false)
            ->assertDontSee('<details id="concern-'.$short->id.'-all">', false)
            ->assertSeeInOrder(['ComLab 3 pin is off.', 'The administrator replied', 'We moved the pin.', 'A long story.', 'Waiting for the administrator’s reply.']);
    }

    public function test_a_report_from_the_360_viewer_starts_the_message(): void
    {
        $message = 'Problem with the 360° photo at Library (photo pn5): <b>';

        $this->actingAs(User::factory()->create(['role' => UserRole::Student]))
            ->get(route('student.help', ['topic' => 'map', 'message' => $message]))
            ->assertOk()
            ->assertSee('value="map" required class="peer sr-only" checked', false)
            ->assertSee('>Problem with the 360° photo at Library (photo pn5): &lt;b&gt;</textarea>', false);
    }

    public function test_your_messages_lists_only_your_own_newest_first_with_their_status(): void
    {
        $student = User::factory()->create(['role' => UserRole::Student]);
        $this->travelTo('2026-11-17 02:00');
        Concern::factory()->for($student)->resolved()->create(['topic' => ConcernTopic::Map, 'message' => 'ComLab 3 pin is off.']);
        $this->travelTo('2026-11-18 02:00');
        Concern::factory()->for($student)->create(['topic' => ConcernTopic::Account, 'message' => 'Cannot sign in on my phone.']);
        Concern::factory()->for(User::factory()->create(['role' => UserRole::Student]))->create(['message' => 'Someone else wrote this.']);

        $this->actingAs($student)
            ->get(route('student.help'))
            ->assertOk()
            ->assertSeeInOrder([
                'Your messages',
                'My account or signing in', 'Open', 'Nov 18, 2026', 'Cannot sign in on my phone.',
                'The map or directions', 'Resolved', 'Nov 17, 2026', 'ComLab 3 pin is off.',
            ])
            ->assertDontSee('Someone else wrote this.');
    }

    public function test_your_messages_shows_only_the_newest_few(): void
    {
        $student = User::factory()->create(['role' => UserRole::Student]);
        Concern::factory()->for($student)->create(['message' => 'The very first message.', 'created_at' => now()->subDay()]);
        Concern::factory()->for($student)->count(HelpController::RECENT_CONCERNS)->create();

        $this->actingAs($student)->get(route('student.help'))->assertOk()->assertDontSee('The very first message.');
    }

    public function test_your_messages_explains_itself_when_empty(): void
    {
        $this->actingAs(User::factory()->create(['role' => UserRole::Student]))
            ->get(route('student.help'))
            ->assertSee('Nothing sent yet. Messages you send show up here with their status.');
    }

    public function test_it_lists_the_emergency_numbers_the_admin_shows(): void
    {
        EmergencyContact::factory()->create(['name' => 'Campus security', 'phone' => '+63 912-000-1111']);
        EmergencyContact::factory()->hidden()->create(['name' => 'Hidden clinic']);

        $this->actingAs(User::factory()->create(['role' => UserRole::Student]))
            ->get(route('student.help'))
            ->assertSeeInOrder(['Emergency numbers', 'href="tel:+639120001111"', 'Campus security'], false)
            ->assertDontSee('Hidden clinic');
    }
}
