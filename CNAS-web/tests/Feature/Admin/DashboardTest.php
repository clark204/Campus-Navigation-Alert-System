<?php

namespace Tests\Feature\Admin;

use App\Enums\LoginChannel;
use App\Enums\UserRole;
use App\Models\Alert;
use App\Models\LoginActivity;
use App\Models\Path;
use App\Models\Room;
use App\Models\SafetyCheck;
use App\Models\User;
use Database\Seeders\CampusMapSeeder;
use Database\Seeders\CollegeSeeder;
use Database\Seeders\ProgramSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * The admin overview: the two-week road of sign-ins, the things to check, accounts, where people go and recent sign-ups.
 */
class DashboardTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed([CollegeSeeder::class, ProgramSeeder::class]);
        // Wednesday 2:14 PM campus time; the week started Monday Nov 9, 00:00 campus time (Nov 8, 16:00 UTC).
        $this->travelTo('2026-11-11 06:14:00');
    }

    private function dashboard(): TestResponse
    {
        $admin = User::factory()->create(['role' => UserRole::Admin, 'created_at' => now()->subMonth()]);

        return $this->actingAs($admin)->get(route('admin.dashboard'))->assertOk();
    }

    public function test_accounts_are_counted_by_role_with_the_number_new_this_week(): void
    {
        User::factory()->count(3)->create(['role' => UserRole::Student, 'created_at' => now()->subDay()]);
        User::factory()->create(['role' => UserRole::Student, 'created_at' => '2026-11-08 15:59:00']); // Sunday night, last week.
        User::factory()->create(['role' => UserRole::Faculty, 'created_at' => '2026-11-08 16:00:00']); // Monday 00:00, this week.

        $this->dashboard()
            ->assertSeeInOrder(['id="accounts-heading"', '>6</p>', '4 new this week, 1 last week'], false)
            ->assertSeeInOrder(['Students</dt>', '>4<', 'Faculty</dt>', '>1<', 'Staff</dt>', '>0<', 'Admins</dt>', '>1<'], false);
    }

    public function test_most_students_by_college_counts_students_only_and_skips_empty_colleges(): void
    {
        User::factory()->count(3)->create(['role' => UserRole::Student, 'program_code' => 'BSCRIM']);
        User::factory()->create(['role' => UserRole::Student, 'program_code' => 'BSIT']);
        User::factory()->count(5)->create(['role' => UserRole::Faculty, 'program_code' => 'BSM']);

        $this->dashboard()
            ->assertSeeInOrder(['Students by college', 'College of Criminology', '3', 'College of Information Technology', '1', 'Recent sign-ups'])
            ->assertDontSee('College of Midwifery</dt>', false);
    }

    public function test_recent_sign_ups_list_the_newest_five_non_admin_accounts(): void
    {
        User::factory()->create(['first_name' => 'Oldest', 'last_name' => 'Student', 'role' => UserRole::Student, 'created_at' => now()->subDays(10)]);
        foreach (range(1, 4) as $daysAgo) {
            User::factory()->create(['first_name' => "Day{$daysAgo}", 'last_name' => 'Student', 'role' => UserRole::Student, 'created_at' => now()->subDays($daysAgo)]);
        }
        User::factory()->create([
            'first_name' => 'Angelica', 'last_name' => 'Dela Cruz', 'school_id' => '20260412', 'program_code' => 'BSIT',
            'role' => UserRole::Student, 'created_at' => now(),
        ]);
        User::factory()->create(['first_name' => 'Another', 'last_name' => 'Admin', 'role' => UserRole::Admin, 'created_at' => now()]);

        $this->dashboard()
            ->assertSeeInOrder([
                'Recent sign-ups',
                'Angelica Dela Cruz', '20260412', 'College of Information Technology', 'Student, today, 2:14 PM',
                'Day1 Student', 'Student, yesterday',
                'Day2 Student', 'Student, Nov 9',
                'Day3 Student', 'Day4 Student',
                'User activity',
            ])
            ->assertDontSee('Oldest Student')
            ->assertDontSee('Another Admin');
    }

    public function test_an_account_without_a_creation_date_shows_as_unknown_instead_of_breaking_the_page(): void
    {
        // An account inserted straight into the database (no Eloquent timestamps), as happened on the dev database.
        $staff = User::factory()->create(['first_name' => 'Vidal', 'last_name' => 'Staff', 'role' => UserRole::Staff]);
        User::query()->whereKey($staff->id)->toBase()->update(['created_at' => null, 'updated_at' => null]);

        $this->dashboard()->assertSeeInOrder(['Recent sign-ups', 'Vidal Staff', 'Staff, date unknown', 'User activity']);
    }

    public function test_campus_map_counts_come_from_the_map_tables(): void
    {
        $this->seed(CampusMapSeeder::class);

        $this->dashboard()
            ->assertViewHas('mapCounts', ['Buildings' => 13, 'Rooms' => 29, 'Walkways' => 11, 'Stairs' => 2])
            ->assertSeeInOrder(['buildings</dt>', '>13<', 'rooms</dt>', '>29<', 'walkways</dt>', '>11<', 'stairs</dt>', '>2<'], false);
    }

    public function test_upper_floor_corridors_are_not_counted_as_walkways(): void
    {
        $this->seed(CampusMapSeeder::class);
        Path::factory()->onFloor(2)->create();

        $this->dashboard()->assertViewHas('mapCounts', fn (array $counts) => $counts['Walkways'] === 11);
    }

    public function test_an_empty_map_counts_nothing(): void
    {
        $this->dashboard()->assertViewHas('mapCounts', ['Buildings' => 0, 'Rooms' => 0, 'Walkways' => 0, 'Stairs' => 0]);
    }

    public function test_an_empty_school_shows_empty_states(): void
    {
        $this->dashboard()
            ->assertSee('No sign-ins today')
            ->assertSee('No emergency or drill sent yet')
            ->assertSee('No device gets alerts yet')
            ->assertSee('No open concerns')
            ->assertSee('No drills in 90 days')
            ->assertSee('No students have registered yet')
            ->assertSee('No one has started directions to a room yet')
            ->assertSee('No one has registered yet');
    }

    public function test_the_road_has_a_block_per_day_with_its_sign_ins_and_new_accounts(): void
    {
        $student = User::factory()->create(['role' => UserRole::Student, 'created_at' => '2026-11-08 16:30:00']); // Monday 12:30 AM on campus.
        LoginActivity::factory()->for($student)->count(3)->create(['channel' => LoginChannel::Web, 'logged_in_at' => now()]);
        LoginActivity::factory()->for($student)->create(['channel' => LoginChannel::Api, 'logged_in_at' => now()]);
        LoginActivity::factory()->for($student)->count(2)->create(['channel' => LoginChannel::Api, 'logged_in_at' => now()->subDays(2)]);
        LoginActivity::factory()->for($student)->create(['channel' => LoginChannel::Web, 'logged_in_at' => now()->subDays(8)]);

        $response = $this->dashboard()
            ->assertSee('aria-label="Today: 4 sign-ins, 3 on the website, 1 in the app"', false)
            ->assertSee('aria-label="Monday, November 9: 2 sign-ins, all in the app, 1 new account"', false)
            ->assertSee('aria-label="Tuesday, November 10: No sign-ins"', false)
            ->assertSeeInOrder(['4 sign-ins today', '6 in the last 7 days by 1 person, 5 more than the 7 days before', 'See who signed in']);

        $html = $response->getContent();
        $this->assertSame(14, substr_count($html, 'data-road-day='));
        // Only today is open, and the blocks are shares of the busiest day.
        $this->assertSame(13, preg_match_all('/data-road-detail="[\d-]+"\s+hidden/', $html));
        $this->assertMatchesRegularExpression('/data-road-day="2026-11-09"[^>]+--share: 0\.5"/', $html);
    }

    public function test_the_last_emergency_counts_the_accounts_that_answered_and_every_call_for_help(): void
    {
        $students = User::factory()->count(3)->create(['role' => UserRole::Student]);
        $alert = Alert::factory()->create(['title' => 'Fire on campus', 'severity' => 'emergency', 'sent_at' => now()->subDay()]);
        SafetyCheck::markSafe($alert, $students[0]);
        // A guest answers without an account, so not one of the 3.
        SafetyCheck::markNeedHelp($alert, hash('sha256', 'guest'), null);

        $this->dashboard()
            ->assertSeeInOrder(['1 of 3 answered the last emergency', route('admin.alerts.show', $alert), 'Fire on campus, Nov 10', '1 asked for help']);
    }

    public function test_where_people_go_lists_the_rooms_with_their_place_on_the_map(): void
    {
        $this->seed(CampusMapSeeder::class);
        $room = Room::query()->firstOrFail();
        User::factory()->count(2)->create()->each(fn (User $user) => DB::table('recent_places')->insert(['user_id' => $user->id, 'room_id' => $room->id, 'used_at' => now()]));

        $this->dashboard()->assertSeeInOrder(['Where people go', 'data-place="'.$room->code.'"', e($room->name), '2 people'], false);
    }

    public function test_the_line_under_the_title_counts_everyone_online_whatever_the_filters(): void
    {
        User::factory()->count(2)->create(['role' => UserRole::Student])
            ->each(fn (User $user) => $user->forceFill(['last_seen_at' => now()])->saveQuietly());
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $this->actingAs($admin)->get(route('admin.dashboard', ['role' => 'faculty']))
            ->assertSeeInOrder(['Wednesday, November 11. 2 people are online now.', 'No one matching these filters is online.']);
    }
}
