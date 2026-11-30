<?php

namespace App\Services\Assistant;

use App\Models\AssistantLog;
use App\Services\ClassSchedules;
use Illuminate\Support\Carbon;

/**
 * Admin Settings → Ask TCC NAV: is it on, is the key set (never its value), and how much it was used per campus day.
 * Counts and totals only, from AssistantLog (which never holds a question).
 */
class AssistantUsage
{
    public const DAYS = 14;

    /** What each intent is called on the admin page. */
    public const INTENT_LABELS = [
        'next_class' => 'Next class',
        'find_place' => 'Finding a place',
        'active_alert' => 'Alerts',
        'emergency_contacts' => 'Emergency numbers',
        'app_help' => 'How to use the app',
        'draft_concern' => 'Report drafts',
        'answer' => 'Other TCC questions',
        'off_topic' => 'Refused (off topic)',
    ];

    public function __construct(private AiGateway $gateway) {}

    /**
     * @return array{
     *     enabled: bool,
     *     configured: bool,
     *     today: array{messages: int, failed: int, tokens: int, cost: float},
     *     days: list<array{date: string, label: string, messages: int, failed: int, tokens: int, cost: float}>,
     *     intents: list<array{label: string, count: int}>,
     *     total: array{messages: int, failed: int, tokens: int, cost: float},
     *     per_day: int,
     * }
     */
    public function summary(): array
    {
        $now = now()->setTimezone(ClassSchedules::TIMEZONE);
        $from = $now->copy()->startOfDay()->subDays(self::DAYS - 1);

        $logs = AssistantLog::query()
            ->where('created_at', '>=', $from->copy()->utc())
            ->get(['intent', 'success', 'total_tokens', 'estimated_cost', 'created_at']);

        $byDay = $logs->groupBy(fn (AssistantLog $log) => Carbon::parse($log->created_at)->setTimezone(ClassSchedules::TIMEZONE)->toDateString());

        $days = [];
        for ($day = $now->copy()->startOfDay(); $day->gte($from); $day->subDay()) {
            $rows = $byDay->get($day->toDateString(), collect());
            $days[] = [
                'date' => $day->toDateString(),
                'label' => $day->isSameDay($now) ? 'Today' : $day->format('D, M j'),
                ...$this->totals($rows),
            ];
        }

        return [
            'enabled' => (bool) config('assistant.enabled'),
            'configured' => $this->gateway->isConfigured(),
            'today' => $this->totals($byDay->get($now->toDateString(), collect())),
            'days' => $days,
            'intents' => $logs->whereNotNull('intent')->countBy('intent')->sortDesc()
                ->map(fn (int $count, string $intent) => ['label' => self::INTENT_LABELS[$intent] ?? $intent, 'count' => $count])
                ->values()->all(),
            'total' => $this->totals($logs),
            'per_day' => (int) config('assistant.per_day', 30),
        ];
    }

    /**
     * @param  iterable<AssistantLog>  $rows
     * @return array{messages: int, failed: int, tokens: int, cost: float}
     */
    private function totals(iterable $rows): array
    {
        $rows = collect($rows);

        return [
            'messages' => $rows->count(),
            'failed' => $rows->where('success', false)->count(),
            'tokens' => (int) $rows->sum('total_tokens'),
            'cost' => round((float) $rows->sum('estimated_cost'), 6),
        ];
    }
}
