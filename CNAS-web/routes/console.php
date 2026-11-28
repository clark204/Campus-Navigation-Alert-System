<?php

use App\Models\DevicePushToken;
use App\Models\EmailCode;
use App\Models\LoginActivity;
use App\Models\RegistrationDraft;
use App\Models\SafetyCheck;
use Illuminate\Foundation\Inspiring;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Drafts expire after 30 minutes; this deletes them. (COR PDFs are never stored.)
Schedule::command('model:prune', ['--model' => [RegistrationDraft::class]])
    ->everyFifteenMinutes()
    ->withoutOverlapping();

// Sign-in history is kept for LoginActivity::RETENTION_DAYS (90), as the register page's privacy notice says.
Schedule::command('model:prune', ['--model' => [LoginActivity::class]])
    ->daily()
    ->withoutOverlapping();

// "I'm safe" answers are deleted SafetyCheck::RETENTION_DAYS (30) after their alert is resolved (Data Privacy Act).
Schedule::command('model:prune', ['--model' => [SafetyCheck::class]])
    ->daily()
    ->withoutOverlapping();

// Expired mobile app tokens are already rejected; this removes them from the table.
Schedule::command('sanctum:prune-expired', ['--hours' => 24])->daily();

// Emailed codes work for 10 minutes (EmailCodes::TTL_MINUTES); expired ones are removed.
Schedule::command('model:prune', ['--model' => [EmailCode::class]])
    ->hourly()
    ->withoutOverlapping();

// Guest phones (no account) that haven't opened the app for DevicePushToken::GUEST_PRUNE_DAYS (60): every alert would
// still be sent to them, so they are deleted. A phone in use sends its token on every app start.
Schedule::command('model:prune', ['--model' => [DevicePushToken::class]])
    ->daily()
    ->withoutOverlapping();

// Bell notifications (partials/notification-bell) are kept 90 days; the replies themselves stay on Help & contact.
Schedule::call(fn () => DatabaseNotification::query()->where('created_at', '<', now()->subDays(90))->delete())
    ->name('prune-notifications')
    ->daily()
    ->withoutOverlapping();

// Hosts with cron but no 24/7 worker (QUEUE_WORK_FROM_SCHEDULER=true, config/queue.php): work the queue for up to
// 55 seconds every minute, so alert pushes and emails go out within about a minute. Last, so the tasks above don't
// wait for it. The lock expires after 2 minutes, so a killed run can't block the next ones for a day.
Schedule::command('queue:work', ['--stop-when-empty', '--max-time=55', '--tries=3', '--timeout=50'])
    ->name('queue-work-from-scheduler')
    ->everyMinute()
    ->when(fn (): bool => (bool) config('queue.work_from_scheduler'))
    ->withoutOverlapping(2);
