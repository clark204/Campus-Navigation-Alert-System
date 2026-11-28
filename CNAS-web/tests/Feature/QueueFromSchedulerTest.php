<?php

namespace Tests\Feature;

use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Tests\TestCase;

/**
 * The cron-only fallback for hosts without a 24/7 queue worker (QUEUE_WORK_FROM_SCHEDULER, docs/deploy-checklist.md).
 */
class QueueFromSchedulerTest extends TestCase
{
    private function queueWorkEvent(): Event
    {
        return collect(app(Schedule::class)->events())
            ->sole(fn (Event $event) => str_contains((string) $event->command, 'queue:work'));
    }

    public function test_it_works_the_queue_every_minute_and_stops_before_the_next_run(): void
    {
        $event = $this->queueWorkEvent();

        $this->assertSame('* * * * *', $event->expression);
        $this->assertStringContainsString('--stop-when-empty', $event->command);
        $this->assertStringContainsString('--max-time=55', $event->command);
        $this->assertTrue($event->withoutOverlapping);
    }

    public function test_it_only_runs_when_turned_on(): void
    {
        config(['queue.work_from_scheduler' => false]);
        $this->assertFalse($this->queueWorkEvent()->filtersPass($this->app));

        config(['queue.work_from_scheduler' => true]);
        $this->assertTrue($this->queueWorkEvent()->filtersPass($this->app));
    }
}
