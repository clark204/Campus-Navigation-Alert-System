<?php

use App\Models\AssistantLog;
use App\Models\DevicePushToken;
use App\Models\EmailCode;
use App\Models\LoginActivity;
use App\Models\RegistrationDraft;
use App\Models\SafetyCheck;
use App\Services\WebCron;
use Illuminate\Console\Scheduling\CallbackEvent;
use Illuminate\Foundation\Inspiring;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Schedule::command would start each task as a child process ("php artisan …"), which Repohive's PHP can't do (exec
// and proc_open are disabled, and /cron/run runs the schedule from a web request: App\Services\WebCron). This runs
// the command inside the scheduler's own PHP process instead. The name is what "php artisan schedule:list" shows.
$inProcess = fn (string $command, array $parameters = []): CallbackEvent => Schedule::call(fn () => Artisan::call($command, $parameters))
    ->name(trim($command.' '.collect($parameters)->flatten()->map(fn (mixed $value) => class_basename((string) $value))->join(' ')));

// Drafts expire after 30 minutes; this deletes them. (COR PDFs are never stored.)
$inProcess('model:prune', ['--model' => [RegistrationDraft::class]])
    ->everyFifteenMinutes()
    ->withoutOverlapping();

// Sign-in history is kept for LoginActivity::RETENTION_DAYS (90), as the register page's privacy notice says.
$inProcess('model:prune', ['--model' => [LoginActivity::class]])
    ->daily()
    ->withoutOverlapping();

// "I'm safe" answers are deleted SafetyCheck::RETENTION_DAYS (30) after their alert is resolved (Data Privacy Act).
$inProcess('model:prune', ['--model' => [SafetyCheck::class]])
    ->daily()
    ->withoutOverlapping();

// "Ask TCC NAV" usage rows (never the questions) are kept AssistantLog::RETENTION_DAYS (90) for the admin's totals.
$inProcess('model:prune', ['--model' => [AssistantLog::class]])
    ->daily()
    ->withoutOverlapping();

// Expired mobile app tokens are already rejected; this removes them from the table.
$inProcess('sanctum:prune-expired', ['--hours' => 24])->daily();

// Emailed codes work for 10 minutes (EmailCodes::TTL_MINUTES); expired ones are removed.
$inProcess('model:prune', ['--model' => [EmailCode::class]])
    ->hourly()
    ->withoutOverlapping();

// Guest phones (no account) that haven't opened the app for DevicePushToken::GUEST_PRUNE_DAYS (60): every alert would
// still be sent to them, so they are deleted. A phone in use sends its token on every app start.
$inProcess('model:prune', ['--model' => [DevicePushToken::class]])
    ->daily()
    ->withoutOverlapping();

// Bell notifications (partials/notification-bell) are kept 90 days; the replies themselves stay on Help & contact.
Schedule::call(fn () => DatabaseNotification::query()->where('created_at', '<', now()->subDays(90))->delete())
    ->name('prune-notifications')
    ->daily()
    ->withoutOverlapping();

// Hosts with a real cron but no 24/7 worker (QUEUE_WORK_FROM_SCHEDULER=true, config/queue.php): work the queue for up
// to 55 seconds every minute, so alert pushes and emails go out within about a minute. Last, so the tasks above don't
// wait for it. The lock expires after 2 minutes, so a killed run can't block the next ones for a day. This one stays a
// child process ("php artisan queue:work"), so it needs proc_open; /cron/run never runs it (WebCron works the queue
// itself, in-process and for less time).
Schedule::command('queue:work', ['--stop-when-empty', '--max-time=55', '--tries=3', '--timeout=50'])
    ->name(WebCron::SCHEDULED_QUEUE_WORK)
    ->everyMinute()
    ->when(fn (): bool => (bool) config('queue.work_from_scheduler') && ! app(WebCron::class)->isRunning())
    ->withoutOverlapping(2);
