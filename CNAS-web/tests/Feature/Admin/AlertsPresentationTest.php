<?php

namespace Tests\Feature\Admin;

use App\Enums\AlertLogAction;
use App\Enums\AlertResolution;
use App\Enums\AlertSeverity;
use App\Enums\AlertType;
use App\Enums\UserRole;
use App\Http\Controllers\Admin\AlertController;
use App\Models\Alert;
use App\Models\SafetyCheck;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class AlertsPresentationTest extends TestCase
{
    use RefreshDatabase;

    public function test_history_lists_each_alert_on_one_line_linking_to_its_report(): void
    {
        Queue::fake();
        Http::preventStrayRequests();
        $admin = User::factory()->create(['role' => UserRole::Admin, 'first_name' => 'Campus', 'last_name' => 'Admin']);
        $alert = Alert::factory()->drill()->resolved('Practice complete.', AlertResolution::FalseAlarm)->create([
            'created_by' => $admin->id,
            'title' => 'Scheduled drill',
        ]);

        $this->actingAs($admin)->get(route('admin.alerts.index'))
            ->assertOk()
            ->assertSee('No alert is active')
            ->assertSeeInOrder(['Past alerts', 'Scheduled drill', 'Drill', 'Emergency', 'False alarm'])
            ->assertSee(route('admin.alerts.show', $alert), false)
            ->assertDontSee('data-resolve-form', false)
            ->assertSee(route('admin.alerts.create'), false);
        Queue::assertNothingPushed();
    }

    public function test_with_no_active_alert_each_kind_opens_the_send_form_and_says_what_it_sends(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->travelTo('2026-11-10 04:00:00');
        Alert::factory()->resolved()->create(['created_by' => $admin->id, 'sent_at' => now()->subDays(12)]);

        $this->actingAs($admin)->get(route('admin.alerts.index'))
            ->assertOk()
            ->assertSee('The last alert was 1 week ago.')
            ->assertSee('No drill has been held yet.')
            ->assertSeeInOrder([route('admin.alerts.create', ['type' => 'fire']), 'data-shown', 'Full-screen alarm', 'Write alert'], false)
            ->assertSeeInOrder([route('admin.alerts.create', ['type' => 'flood']), 'data-severity="warning"', 'data-title="Flooding on campus"', 'Popup with a chime'], false)
            ->assertSeeInOrder([route('admin.alerts.create', ['type' => 'other']), 'data-severity="advisory"', 'Banner on every page'], false);
    }

    public function test_past_alerts_are_grouped_by_campus_day(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->travelTo('2026-11-10 04:00:00');
        // 11:30 PM on Nov 8 and 12:30 AM on Nov 9, campus time: the same day in UTC.
        foreach (['Late' => '2026-11-08 15:30:00', 'Early' => '2026-11-08 16:30:00', 'Last year' => '2025-11-08 04:00:00'] as $title => $sentAt) {
            Alert::factory()->resolved()->create(['created_by' => $admin->id, 'title' => $title, 'sent_at' => $sentAt, 'resolved_at' => $sentAt]);
        }

        $this->actingAs($admin)->get(route('admin.alerts.index'))
            ->assertSeeInOrder(['Mon, Nov 9', 'Early', '12:30 AM', 'Sun, Nov 8', 'Late', '11:30 PM', 'Sat, Nov 8, 2025', 'Last year']);
    }

    public function test_the_report_shows_the_original_wording_escaped_and_the_activity(): void
    {
        Queue::fake();
        Http::preventStrayRequests();
        $admin = User::factory()->create(['role' => UserRole::Admin, 'first_name' => 'Campus', 'last_name' => 'Admin']);
        $alert = Alert::factory()->drill()->resolved('Practice complete.', AlertResolution::FalseAlarm)->create([
            'created_by' => $admin->id,
            'title' => 'Scheduled drill',
            'message' => '<script>alert("test")</script> Original message.',
            'what_to_do' => 'Use the nearest safe exit.',
            'instructions' => "First line.\nSecond line.",
        ]);
        $alert->logs()->create(['action' => AlertLogAction::Sent, 'user_id' => $admin->id, 'created_at' => now()]);

        $this->actingAs($admin)->get(route('admin.alerts.show', $alert))
            ->assertOk()
            ->assertSeeInOrder(['Scheduled drill', 'Fire drill, emergency level.', 'Outcome', 'False alarm', 'Lasted', 'What happened', 'Sent to everyone', 'by Campus Admin', 'Ended: False alarm', 'Practice complete.'])
            ->assertSee('Use the nearest safe exit.')
            ->assertSee($alert->message)
            ->assertDontSee($alert->message, false)
            ->assertSee($alert->instructions)
            // The phone shows the alert as everyone got it.
            ->assertSeeInOrder(['data-phone-preview', 'DRILL · FIRE', 'Scheduled drill', 'Use the nearest safe exit.', 'What people saw'], false);
        $this->assertSame($alert->message, $alert->fresh()->message);
    }

    public function test_the_report_lists_each_help_request_and_who_helped(): void
    {
        Queue::fake();
        $admin = User::factory()->create(['role' => UserRole::Admin, 'first_name' => 'Rita', 'last_name' => 'Reyes']);
        $alert = Alert::factory()->create(['created_by' => $admin->id]);
        $person = User::factory()->create(['first_name' => 'Ana', 'last_name' => 'Cruz']);
        $check = SafetyCheck::markNeedHelp($alert, $person, 'Stuck on the 2nd floor', ['latitude' => 8.5, 'longitude' => 124.7, 'accuracy' => 12.0]);
        $check->respond($admin);
        $check->markHelped($admin);
        $alert->resolve('All clear.', $admin);

        $this->actingAs($admin)->get(route('admin.alerts.show', $alert))
            ->assertOk()
            ->assertSee('1 needed help')
            ->assertSeeInOrder(['What happened', 'Responding to Ana Cruz', 'Helped Ana Cruz', 'Ended: All clear', 'Help requests', 'Ana Cruz', 'Helped in', '“Stuck on the 2nd floor”', 'asked for help', 'Rita Reyes responded', 'marked helped by Rita Reyes'])
            ->assertSee('data-help-points', false);
    }

    public function test_the_report_of_an_emergency_nobody_needed_help_in_shows_the_place_instead_of_an_empty_list(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $alert = Alert::factory()->pinned(50)->resolved()->create(['created_by' => $admin->id]);
        SafetyCheck::markSafe($alert, User::factory()->create());

        $this->actingAs($admin)->get(route('admin.alerts.show', $alert))
            ->assertOk()
            ->assertSeeInOrder(['1 safe', 'No one asked for help.', 'Where it was', 'data-alert-map', 'data-radius="50"'], false)
            ->assertDontSee('needed help')
            ->assertDontSee('data-help-workspace', false);
    }

    public function test_the_report_says_when_answers_were_deleted(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $alert = Alert::factory()->resolved()->create(['created_by' => $admin->id, 'resolved_at' => now()->subDays(SafetyCheck::RETENTION_DAYS + 1)]);

        $this->actingAs($admin)->get(route('admin.alerts.show', $alert))
            ->assertOk()
            ->assertSee('Deleted. Answers are kept for 30 days after an alert ends.')
            ->assertDontSee('data-help-workspace', false);
    }

    public function test_active_wording_and_safeguards_remain_available(): void
    {
        Queue::fake();
        Http::preventStrayRequests();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $alert = Alert::factory()->warning()->create(['created_by' => $admin->id, 'what_to_do' => 'Move to higher ground.']);

        $this->actingAs($admin)->get(route('admin.alerts.index'))
            ->assertOk()
            ->assertSee('Active now: Flood')
            ->assertSee('Move to higher ground.')
            ->assertSee('End the active alert before sending another.')
            ->assertSee(route('admin.alerts.edit', $alert), false)
            ->assertSee(route('admin.alerts.resolve', $alert), false)
            ->assertSee('data-safety-live', false)
            ->assertSee('data-submit-once', false)
            ->assertSee('End this alert? Everyone gets a notification.')
            // A warning doesn't ask "I need help", so there is no help map.
            ->assertDontSee('data-help-workspace', false)
            ->assertDontSee(route('admin.alerts.create'), false);
        Queue::assertNothingPushed();
    }

    public function test_history_keeps_pagination_and_does_not_lose_older_records(): void
    {
        Queue::fake();
        Http::preventStrayRequests();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        Alert::factory()->count(AlertController::HISTORY_PER_PAGE)->resolved()->create(['created_by' => $admin->id, 'sent_at' => now()]);
        // Resolved a day ago too: with resolved_at = now() it could be the newest resolved alert (the clock ticks while
        // the page's worth are made) and show in the alert banner on page 1.
        Alert::factory()->resolved()->create(['created_by' => $admin->id, 'title' => 'Older archived advisory', 'sent_at' => now()->subDay(), 'resolved_at' => now()->subDay()]);

        $this->actingAs($admin)->get(route('admin.alerts.index'))
            ->assertOk()->assertDontSee('Older archived advisory')->assertSee('page=2', false);
        $this->get(route('admin.alerts.index', ['page' => 2]))
            ->assertOk()->assertSee('Older archived advisory');
        Queue::assertNothingPushed();
    }

    public function test_history_filters_by_search_type_level_drill_and_month_and_keeps_them_across_pages(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->travelTo('2026-10-15 04:00:00');
        Alert::factory()->resolved()->create(['created_by' => $admin->id, 'title' => 'October flood', 'type' => AlertType::Flood, 'severity' => AlertSeverity::Warning, 'is_drill' => false, 'sent_at' => now()]);
        $this->travelTo('2026-11-10 04:00:00');
        Alert::factory()->drill()->resolved()->create(['created_by' => $admin->id, 'title' => 'November fire drill', 'type' => AlertType::Fire, 'sent_at' => now()]);
        Alert::factory()->resolved()->create(['created_by' => $admin->id, 'title' => 'Gas leak near canteen', 'type' => AlertType::Other, 'severity' => AlertSeverity::Advisory, 'is_drill' => false, 'sent_at' => now()]);

        // Past the "All clear" banner, whose alert data is on every page.
        $this->travel(1)->hour();
        $index = fn (array $filters) => $this->actingAs($admin)->get(route('admin.alerts.index', $filters))->assertOk();

        $index(['q' => 'canteen'])->assertSee('Gas leak near canteen')->assertDontSee('October flood')->assertDontSee('November fire drill')->assertSee('1 alert matches the filters.')
            // The tabs count what the other filters let through, and keep them.
            ->assertSeeInOrder(['All <span class="tabular-nums">1</span>', 'Real <span class="tabular-nums">1</span>', 'Drills <span class="tabular-nums">0</span>'], false)
            ->assertSee('q=canteen&amp;kind=drill', false);
        $index(['type' => 'flood'])->assertSee('October flood')->assertDontSee('Gas leak near canteen');
        $index(['severity' => 'advisory'])->assertSee('Gas leak near canteen')->assertDontSee('October flood');
        $index(['kind' => 'drill'])->assertSee('November fire drill')->assertDontSee('Gas leak near canteen');
        $index(['kind' => 'real'])->assertDontSee('November fire drill')->assertSee('October flood');
        $index(['month' => '2026-10'])->assertSee('October flood')->assertDontSee('Gas leak near canteen');
        $index([])->assertSeeInOrder(['All months', 'November 2026', 'October 2026']);
        // Nonsense is ignored rather than failing.
        $index(['type' => 'meteor', 'month' => '2026-13', 'kind' => 'maybe'])->assertSee('October flood')->assertSee('Gas leak near canteen');

        Alert::factory()->count(AlertController::HISTORY_PER_PAGE)->resolved()->create(['created_by' => $admin->id, 'type' => AlertType::Flood, 'sent_at' => now()]);
        $index(['type' => 'flood'])->assertSee('type=flood&amp;page=2', false);
    }
}
