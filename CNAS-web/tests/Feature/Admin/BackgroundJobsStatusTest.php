<?php

namespace Tests\Feature\Admin;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * System status → "Background jobs" (SystemStatus::backgroundJobs) and its warning on the admin dashboard, web and app.
 */
class BackgroundJobsStatusTest extends TestCase
{
    use RefreshDatabase;

    /** Stands in for what a job payload can hold (an email code, a name): it must never reach the page. */
    private const SECRET = 'code-482913-Juan-Dela-Cruz';

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        config(['queue.default' => 'database']);
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
    }

    private function failedJob(int $hoursAgo): void
    {
        DB::table('failed_jobs')->insert([
            'uuid' => (string) Str::uuid(),
            'connection' => 'database',
            'queue' => 'default',
            'payload' => json_encode(['data' => self::SECRET]),
            'exception' => 'RuntimeException: '.self::SECRET,
            'failed_at' => now()->subHours($hoursAgo),
        ]);
    }

    private function waitingJob(int $minutesAgo, bool $reserved = false): void
    {
        $at = now()->subMinutes($minutesAgo)->getTimestamp();
        DB::table('jobs')->insert([
            'queue' => 'default',
            'payload' => json_encode(['data' => self::SECRET]),
            'attempts' => 0,
            'reserved_at' => $reserved ? $at : null,
            'available_at' => $at,
            'created_at' => $at,
        ]);
    }

    private function statusTab(): TestResponse
    {
        return $this->actingAs($this->admin)->get(route('admin.settings', ['tab' => 'system-status']))->assertOk();
    }

    public function test_it_is_ok_with_no_failed_or_stuck_jobs(): void
    {
        $this->failedJob(hoursAgo: 25);
        $this->waitingJob(minutesAgo: 2);
        $this->waitingJob(minutesAgo: -15); // the receipt check, due later
        $this->waitingJob(minutesAgo: 30, reserved: true); // a worker is running it

        $this->statusTab()->assertSeeInOrder(['Background jobs', 'OK', 'No job failed in the last 24 hours, and none has waited more than 5 minutes.'], false);
        $this->actingAs($this->admin)->get(route('admin.dashboard'))->assertDontSee('data-jobs-warning', false);
    }

    public function test_failed_jobs_in_the_last_24_hours_turn_it_red_with_the_count_and_the_command(): void
    {
        $this->failedJob(hoursAgo: 1);
        $this->failedJob(hoursAgo: 23);

        $this->statusTab()
            ->assertSeeInOrder(['Background jobs', 'Needs attention', '2 jobs failed in the last 24 hours', 'php artisan queue:failed'], false)
            ->assertDontSee(self::SECRET);
    }

    public function test_a_job_waiting_over_5_minutes_means_the_worker_is_not_running(): void
    {
        $this->waitingJob(minutesAgo: 12);

        $this->statusTab()
            ->assertSeeInOrder(['Background jobs', 'Needs attention', 'The oldest waiting job has waited 12 minutes', 'Start the queue worker'], false)
            ->assertDontSee(self::SECRET);
    }

    public function test_the_web_dashboard_warns_while_it_is_red(): void
    {
        $this->failedJob(hoursAgo: 1);

        $this->actingAs($this->admin)->get(route('admin.dashboard'))
            ->assertOk()
            ->assertSee('data-jobs-warning', false)
            ->assertSee('1 job failed in the last 24 hours')
            ->assertSee(route('admin.settings', ['tab' => 'system-status']), false)
            ->assertDontSee(self::SECRET);
    }

    public function test_the_app_dashboard_gets_the_warning_only_while_it_is_red(): void
    {
        Sanctum::actingAs($this->admin);

        $this->getJson(route('api.admin.dashboard'))->assertOk()->assertJsonPath('jobs_warning', null);

        $this->waitingJob(minutesAgo: 9);
        $response = $this->getJson(route('api.admin.dashboard'))->assertOk();

        $this->assertStringContainsString('waited 9 minutes', $response->json('jobs_warning'));
        $this->assertStringNotContainsString(self::SECRET, $response->getContent());
    }

    public function test_without_the_database_queue_nothing_can_wait(): void
    {
        config(['queue.default' => 'sync']);
        $this->failedJob(hoursAgo: 1);

        $this->statusTab()->assertSeeInOrder(['Background jobs', 'OK', 'Jobs run as soon as they are sent'], false);
    }
}
