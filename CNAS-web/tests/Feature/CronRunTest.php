<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\RegistrationDraft;
use App\Models\User;
use App\Services\WebCron;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

/**
 * /cron/run (CronController, WebCron): cron-job.org's every-minute call on a host without crontab or worker, and its
 * line in System status.
 */
class CronRunTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = '6f1c0b8e2a9d4f7c3e5b1a0d9c8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0e';

    /** Stands in for what a job can hold (an email code, a name): it must never reach the response. */
    private const SECRET = 'code-482913-Juan-Dela-Cruz';

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.cron.token' => self::TOKEN, 'queue.default' => 'database']);
        // A minute when no scheduled task is due (the next is the 15-minute one at 10:15).
        $this->travelTo(now()->setDate(2026, 11, 29)->setTime(10, 7));
    }

    private function cron(?string $token = self::TOKEN): TestResponse
    {
        return $this->call('POST', '/cron/run', server: $token === null ? [] : ['HTTP_X_CRON_TOKEN' => $token]);
    }

    private function queueJob(): void
    {
        $secret = self::SECRET;
        dispatch(function () use ($secret): void {
            Cache::put('cron-test-job', $secret);
        });
    }

    public function test_a_missing_or_wrong_token_gets_404_and_does_nothing(): void
    {
        $this->queueJob();

        $this->cron(token: null)->assertNotFound();
        $this->cron(token: 'wrong')->assertNotFound();
        $this->cron(token: self::TOKEN.'x')->assertNotFound();
        $this->get('/cron/run?token=wrong')->assertNotFound();
        $this->get('/cron/run?token[]='.self::TOKEN)->assertNotFound();

        $this->assertDatabaseCount('jobs', 1);
        $this->assertNull(app(WebCron::class)->lastRunAt());
    }

    #[TestWith([''])]
    #[TestWith(['short-token'])]
    public function test_an_empty_or_short_cron_token_turns_the_url_off(string $token): void
    {
        config(['services.cron.token' => $token]);

        $this->cron(token: $token)->assertNotFound();
    }

    public function test_with_nothing_to_do_it_answers_204_without_cookies_and_records_the_call(): void
    {
        $this->cron()
            ->assertNoContent()
            ->assertHeaderMissing('Set-Cookie');

        $this->assertTrue(app(WebCron::class)->lastRunAt()->equalTo(now()));
    }

    public function test_get_with_the_token_in_the_query_works_too(): void
    {
        $this->get('/cron/run?token='.self::TOKEN)->assertNoContent();
    }

    public function test_it_works_the_queue_and_returns_only_counts(): void
    {
        $this->queueJob();
        $this->queueJob();

        $response = $this->cron()
            ->assertOk()
            ->assertExactJson(['tasks' => 0, 'jobs' => 2, 'failed' => 0])
            ->assertHeaderMissing('Set-Cookie');

        $this->assertSame(self::SECRET, Cache::get('cron-test-job'));
        $this->assertDatabaseCount('jobs', 0);
        $this->assertStringNotContainsString(self::SECRET, $response->getContent());
        $this->assertStringNotContainsString(self::TOKEN, $response->getContent());
    }

    public function test_it_runs_the_due_scheduled_tasks_in_this_process(): void
    {
        $this->travelTo(now()->setTime(10, 15));
        $expired = new RegistrationDraft;
        $expired->forceFill(['token_hash' => RegistrationDraft::hashToken('expired'), 'data' => [], 'expires_at' => now()->subMinute()])->save();

        $this->cron()->assertOk()->assertExactJson(['tasks' => 1, 'jobs' => 0, 'failed' => 0]);

        $this->assertModelMissing($expired);
    }

    public function test_it_never_runs_the_scheduled_queue_work_which_needs_a_child_process(): void
    {
        config(['queue.work_from_scheduler' => true]);

        $this->cron()->assertNoContent();
    }

    public function test_a_call_while_the_previous_one_is_still_running_does_nothing(): void
    {
        $this->queueJob();
        $running = Cache::lock(WebCron::LOCK, 60);
        $running->get();

        $this->cron()->assertNoContent();
        $this->assertDatabaseCount('jobs', 1);

        $running->release();
        $this->cron()->assertOk()->assertJsonPath('jobs', 1);
    }

    public function test_more_than_4_calls_a_minute_from_one_address_are_refused(): void
    {
        for ($call = 1; $call <= 4; $call++) {
            $this->cron()->assertNoContent();
        }

        $this->cron()->assertTooManyRequests()->assertHeader('Retry-After');
    }

    private function cronStatus(): TestResponse
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        return $this->actingAs($admin)->get(route('admin.settings', ['tab' => 'system-status']))->assertOk();
    }

    public function test_status_is_green_while_the_last_call_is_under_3_minutes_old(): void
    {
        $this->cron();
        $this->travel(2)->minutes();

        $this->cronStatus()
            ->assertSeeInOrder(['Cron URL (/cron/run)', 'OK', 'Last ran 2 minutes ago.'], false)
            ->assertDontSee(self::TOKEN);
    }

    public function test_status_is_red_when_the_last_call_is_old_or_there_was_none(): void
    {
        $this->cronStatus()->assertSeeInOrder(['Cron URL (/cron/run)', 'Needs attention', 'hasn’t been called yet', 'cron-job.org'], false);

        $this->cron();
        $this->travel(4)->minutes();

        $this->cronStatus()
            ->assertSeeInOrder(['Cron URL (/cron/run)', 'Needs attention', 'Last ran 4 minutes ago', 'X-Cron-Token'], false)
            ->assertDontSee(self::TOKEN);
    }

    public function test_status_says_off_without_turning_red_when_cron_token_is_empty(): void
    {
        config(['services.cron.token' => '']);

        $this->cronStatus()->assertSeeInOrder(['Cron URL (/cron/run)', 'OK', 'Off: CRON_TOKEN is empty.'], false);
    }

    public function test_status_is_red_when_cron_token_is_too_short(): void
    {
        config(['services.cron.token' => 'short-token']);

        $this->cronStatus()->assertSeeInOrder(['Cron URL (/cron/run)', 'Needs attention', 'shorter than 32 characters'], false);
    }
}
