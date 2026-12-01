{{-- Settings → Ask TCC NAV (docs/assistant.md): read-only. Whether it is on, whether the key is set (never its value),
     and use per campus day from AssistantLog (counts and totals only; questions are never stored). Turning it on or
     off is ASSISTANT_ENABLED in the server's .env. Needs $usage (AssistantUsage::summary()). --}}
@php
    $cost = fn (float $value): string => number_format($value, $value > 0 && $value < 0.01 ? 4 : 2);
    $busiest = max(1, collect($usage['days'])->max('messages'));
    [$stateLabel, $stateClass] = match (true) {
        $usage['enabled'] && $usage['configured'] => ['On', 'bg-safe-tint text-safe'],
        $usage['enabled'] => ['On, but the key is missing', 'bg-alarm/10 text-alarm'],
        default => ['Off', 'bg-bg-light text-text-muted ring-1 ring-border'],
    };
@endphp
<div class="flex flex-col gap-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="max-w-2xl">
            <h2 class="font-semibold">Ask TCC NAV</h2>
            <p class="mt-1 text-sm text-text-muted">
                The assistant in the student, faculty and staff portals and the app. It answers from TCC NAV’s own data and
                never sends anything without the user’s tap. Questions go to the Repohive AI gateway and are not stored here:
                this page only counts them.
            </p>
        </div>
        <span class="inline-flex min-h-8 items-center rounded-full px-3 text-xs font-semibold {{ $stateClass }}" data-assistant-state>{{ $stateLabel }}</span>
    </div>

    @if (! $usage['enabled'] || ! $usage['configured'])
        <p class="rounded-xl border border-dashed border-border bg-bg-light px-4 py-3 text-sm text-text-muted">
            @if (! $usage['configured'])
                Set <code class="font-semibold text-text-primary">CLIENT_AI_API_KEY</code> in the server’s .env.
            @endif
            Then set <code class="font-semibold text-text-primary">ASSISTANT_ENABLED=true</code> and clear the config cache
            (<code class="font-semibold text-text-primary">php artisan config:cache</code>) to show the button to everyone.
        </p>
    @endif

    <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        @foreach ([
            ['Questions today', number_format($usage['today']['messages'])],
            ['Failed today', number_format($usage['today']['failed'])],
            ['Tokens today', number_format($usage['today']['tokens'])],
            ['Est. cost today', $cost($usage['today']['cost'])],
        ] as [$label, $value])
            <div class="rounded-xl border border-border bg-bg-light px-4 py-3">
                <dt class="text-xs text-text-muted">{{ $label }}</dt>
                <dd class="mt-0.5 text-xl font-semibold text-primary tabular-nums">{{ $value }}</dd>
            </div>
        @endforeach
    </dl>

    <div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
        {{-- A week a page, in the browser (table-search.js), so the table never makes the page long. --}}
        <div class="overflow-x-auto rounded-xl border border-border" data-table-search-root data-page-size="7">
            <table class="w-full min-w-[32rem] text-sm">
                <caption class="sr-only">Ask TCC NAV use per day, the last {{ App\Services\Assistant\AssistantUsage::DAYS }} days</caption>
                <thead class="bg-bg-light text-left text-xs text-text-muted">
                    <tr>
                        <th scope="col" class="px-4 py-2 font-semibold">Day (campus time)</th>
                        <th scope="col" class="px-4 py-2 font-semibold">Questions</th>
                        <th scope="col" class="px-4 py-2 text-right font-semibold">Failed</th>
                        <th scope="col" class="px-4 py-2 text-right font-semibold">Tokens</th>
                        <th scope="col" class="px-4 py-2 text-right font-semibold">Est. cost</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-border">
                    @foreach ($usage['days'] as $day)
                        <tr data-row @class(['text-text-muted' => $day['messages'] === 0])>
                            <th scope="row" class="px-4 py-2 text-left font-medium whitespace-nowrap">{{ $day['label'] }}</th>
                            <td class="px-4 py-2">
                                <span class="flex items-center gap-2">
                                    <span class="w-8 tabular-nums">{{ $day['messages'] }}</span>
                                    <span class="h-2 flex-1 rounded-full bg-bg-light" aria-hidden="true">
                                        <span class="block h-2 rounded-full bg-secondary" style="width: {{ round($day['messages'] / $busiest * 100) }}%"></span>
                                    </span>
                                </span>
                            </td>
                            <td @class(['px-4 py-2 text-right tabular-nums', 'font-semibold text-alarm' => $day['failed'] > 0])>{{ $day['failed'] }}</td>
                            <td class="px-4 py-2 text-right tabular-nums">{{ number_format($day['tokens']) }}</td>
                            <td class="px-4 py-2 text-right tabular-nums">{{ $cost($day['cost']) }}</td>
                        </tr>
                    @endforeach
                </tbody>
                <tfoot class="bg-bg-light font-semibold">
                    <tr>
                        <th scope="row" class="px-4 py-2 text-left">{{ App\Services\Assistant\AssistantUsage::DAYS }} days</th>
                        <td class="px-4 py-2 tabular-nums">{{ number_format($usage['total']['messages']) }}</td>
                        <td class="px-4 py-2 text-right tabular-nums">{{ number_format($usage['total']['failed']) }}</td>
                        <td class="px-4 py-2 text-right tabular-nums">{{ number_format($usage['total']['tokens']) }}</td>
                        <td class="px-4 py-2 text-right tabular-nums">{{ $cost($usage['total']['cost']) }}</td>
                    </tr>
                </tfoot>
            </table>
            <nav aria-label="Usage pages" data-pager hidden class="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3"></nav>
        </div>

        <div class="rounded-xl border border-border p-4">
            <h3 class="text-sm font-semibold">What people asked about</h3>
            <p class="mt-0.5 text-xs text-text-muted">The last {{ App\Services\Assistant\AssistantUsage::DAYS }} days, by what the assistant did.</p>
            @if ($usage['intents'] === [])
                <p class="mt-4 text-sm text-text-muted">No questions yet.</p>
            @else
                <ul class="mt-3 space-y-2 text-sm">
                    @foreach ($usage['intents'] as $intent)
                        <li class="flex items-center justify-between gap-3">
                            <span>{{ $intent['label'] }}</span>
                            <span class="font-semibold tabular-nums">{{ $intent['count'] }}</span>
                        </li>
                    @endforeach
                </ul>
            @endif
        </div>
    </div>

    <p class="text-xs text-text-muted">
        Limits: {{ config('assistant.per_minute', 5) }} questions a minute and {{ $usage['per_day'] }} a day per person.
        The cost is the gateway’s own estimate. Usage rows are kept {{ App\Models\AssistantLog::RETENTION_DAYS }} days.
    </p>
</div>
