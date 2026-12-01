<?php

namespace App\Services;

use Illuminate\Console\Events\ScheduledTaskStarting;
use Illuminate\Console\Scheduling\Event as ScheduledEvent;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Console\Kernel as ConsoleKernel;
use Illuminate\Queue\Events\JobFailed;
use Illuminate\Queue\Events\JobProcessed;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;

/**
 * /cron/run (CronController): Repohive has no crontab and no 24/7 worker, so cron-job.org calls this URL every minute
 * and it does what "php artisan schedule:run" and a worker would do, inside this web request's PHP process (exec and
 * proc_open are disabled there, so nothing may start a child process). docs/deploy-checklist.md 1.12.
 */
class WebCron
{
    /** CRON_TOKEN must be at least this long, or /cron/run stays off (a short one could be guessed). */
    public const MIN_TOKEN_LENGTH = 32;

    /** How long one call works the queue: under cron-job.org's 30-second timeout and under TIME_LIMIT_SECONDS. */
    public const QUEUE_MAX_SECONDS = 20;

    /** queue:work --timeout: a bit less than QUEUE_MAX_SECONDS. */
    public const JOB_TIMEOUT_SECONDS = 18;

    /** How much memory the queue worker may add to this process before it stops (megabytes). */
    public const QUEUE_MEMORY_ROOM_MB = 96;

    /** set_time_limit for one call: the due tasks plus QUEUE_MAX_SECONDS, with room to spare. */
    public const TIME_LIMIT_SECONDS = 50;

    /** System status shows "Cron URL" green while the last call is this recent. */
    public const FRESH_MINUTES = 3;

    /** routes/console.php: the scheduled queue:work for a real cron. It starts a child process, so this never runs it. */
    public const SCHEDULED_QUEUE_WORK = 'queue-work-from-scheduler';

    /** The cache lock one call holds, so calls never overlap. */
    public const LOCK = 'web-cron:lock';

    private const LAST_RUN = 'web-cron:last-run';

    private static bool $running = false;

    /** Whether CRON_TOKEN is set and long enough for /cron/run to answer. */
    public function enabled(): bool
    {
        return strlen($this->token()) >= self::MIN_TOKEN_LENGTH;
    }

    public function tokenIsTooShort(): bool
    {
        return $this->token() !== '' && ! $this->enabled();
    }

    public function accepts(mixed $given): bool
    {
        return $this->enabled() && is_string($given) && hash_equals($this->token(), $given);
    }

    /** True during a call, so the schedule leaves out SCHEDULED_QUEUE_WORK (routes/console.php). */
    public function isRunning(): bool
    {
        return self::$running;
    }

    /** When /cron/run was last called with the right token (null: never, or since the cache was cleared). */
    public function lastRunAt(): ?Carbon
    {
        $timestamp = Cache::get(self::LAST_RUN);

        return is_int($timestamp) ? Carbon::createFromTimestamp($timestamp) : null;
    }

    /**
     * Runs the due scheduled tasks, then works the queue until it is empty or QUEUE_MAX_SECONDS have passed. Counts
     * only, never what a job holds (names, email codes).
     *
     * @return array{tasks: int, jobs: int, failed: int}|null null when there was nothing to do, or the previous call is still running
     */
    public function run(): ?array
    {
        Cache::forever(self::LAST_RUN, now()->getTimestamp());

        $lock = Cache::lock(self::LOCK, self::TIME_LIMIT_SECONDS + 10);
        if (! $lock->get()) {
            return null;
        }

        // cron-job.org hangs up after 30 seconds: keep going, so a job isn't cut off halfway.
        if (function_exists('ignore_user_abort')) {
            ignore_user_abort(true);
        }
        $timeLimit = (int) ini_get('max_execution_time');
        $raisedTimeLimit = function_exists('set_time_limit') && set_time_limit(self::TIME_LIMIT_SECONDS);
        self::$running = true;

        try {
            // The schedule is defined in routes/console.php, which only the console kernel loads.
            app(ConsoleKernel::class)->bootstrap();
            $dueTasks = app(Schedule::class)->dueEvents(app())->filter(fn (ScheduledEvent $event) => $event->filtersPass(app()));
            $hasJobs = $this->hasJobsToRun();

            if ($dueTasks->isEmpty() && ! $hasJobs) {
                return null;
            }

            $summary = ['tasks' => 0, 'jobs' => 0, 'failed' => 0];
            Event::listen(ScheduledTaskStarting::class, function () use (&$summary): void {
                $summary['tasks']++;
            });
            Event::listen(JobProcessed::class, function () use (&$summary): void {
                $summary['jobs']++;
            });
            Event::listen(JobFailed::class, function () use (&$summary): void {
                $summary['failed']++;
            });

            if ($dueTasks->isNotEmpty()) {
                Artisan::call('schedule:run');
            }

            if ($hasJobs) {
                $seconds = $this->queueSeconds($raisedTimeLimit ? self::TIME_LIMIT_SECONDS : $timeLimit);
                Artisan::call('queue:work', [
                    '--stop-when-empty' => true,
                    '--max-time' => $seconds,
                    '--timeout' => max(1, min(self::JOB_TIMEOUT_SECONDS, $seconds - 2)),
                    '--tries' => 3,
                    // The worker runs inside this process and stops once the whole process is past --memory (128 MB by
                    // default), so it gets room above what the process already uses rather than a fixed total.
                    '--memory' => self::queueMemoryMegabytes(),
                ]);
            }

            return $summary;
        } finally {
            self::$running = false;
            $lock->release();
            if ($raisedTimeLimit) {
                set_time_limit($timeLimit);
            }
        }
    }

    /** queue:work --memory for the in-process worker: what this process already uses plus QUEUE_MEMORY_ROOM_MB. */
    public static function queueMemoryMegabytes(): int
    {
        return max(128, (int) ceil(memory_get_usage(true) / 1024 / 1024) + self::QUEUE_MEMORY_ROOM_MB);
    }

    private function token(): string
    {
        return (string) config('services.cron.token');
    }

    /** Jobs that are due now, including ones a killed call left reserved (queue:work takes those back too). */
    private function hasJobsToRun(): bool
    {
        if (config('queue.default') !== 'database') {
            return false;
        }

        return DB::connection(config('queue.connections.database.connection'))
            ->table(config('queue.connections.database.table', 'jobs'))
            ->where('available_at', '<=', now()->getTimestamp())
            ->exists();
    }

    /**
     * QUEUE_MAX_SECONDS, or less when max_execution_time couldn't be raised and too little of it is left: stop 10
     * seconds before PHP would end the request.
     */
    private function queueSeconds(int $timeLimit): int
    {
        if ($timeLimit <= 0) {
            return self::QUEUE_MAX_SECONDS;
        }

        $elapsed = (int) ceil(microtime(true) - (float) request()->server('REQUEST_TIME_FLOAT', microtime(true)));

        return max(1, min(self::QUEUE_MAX_SECONDS, $timeLimit - $elapsed - 10));
    }
}
