{{-- Settings → Ask TCC NAV (docs/assistant.md): read-only. Whether it is on, whether the key is set (never its value),
     and use per campus day from AssistantLog (counts and totals only; questions are never stored). Turning it on or
     off is ASSISTANT_ENABLED in the server's .env. Needs $usage (AssistantUsage::summary()). --}}
@php
    $cost = fn (float $value): string => number_format($value, $value > 0 && $value < 0.01 ? 4 : 2);
    $sum = fn (array $totals): string => Str::plural('question', $totals['messages'], prependCount: true)
        .($totals['messages'] ? ', '.($totals['failed'] ? number_format($totals['failed']) : 'none').' failed, '.number_format($totals['tokens']).' tokens' : '');
    $days = array_reverse($usage['days']);
    $busiest = max(1, collect($days)->max('messages'));
    $length = App\Services\Assistant\AssistantUsage::DAYS;
    [$state, $tone] = match (true) {
        $usage['enabled'] && $usage['configured'] => ['On', 'good'],
        $usage['enabled'] => ['On, but the key is missing', 'bad'],
        default => ['Off', 'off'],
    };
@endphp
<header>
    <h2>Ask TCC NAV<span class="state" data-tone="{{ $tone }}" data-assistant-state>{{ $state }}</span></h2>
    <p>The assistant in the portals and the app. Questions go to the Repohive AI gateway. They are counted here, never kept.</p>
</header>

@if ($tone !== 'good')
    <div class="fix mb-6">
        <h3>{{ $usage['configured'] ? 'It is turned off' : 'It has no key yet' }}</h3>
        <p>
            On the server, @unless ($usage['configured']) set <code>CLIENT_AI_API_KEY</code> in .env, then @endunless
            set <code>ASSISTANT_ENABLED=true</code> and run <code>php artisan config:cache</code> to show the button to everyone.
        </p>
    </div>
@endif

<div class="ask">
    <div>
        <h3>Questions a day</h3>
        <ol class="days">
            @foreach ($days as $day)
                <li style="--part: {{ round($day['messages'] / $busiest, 3) }}" title="{{ $day['label'] }}: {{ $sum($day) }}">
                    <b>{{ $day['messages'] }}</b><i></i><span @class(['sr-only' => ! $loop->last && $loop->remaining % 3 !== 0])>{{ $loop->last ? 'Today' : Carbon\Carbon::parse($day['date'])->format('M j') }}</span>
                </li>
            @endforeach
        </ol>
    </div>
    <div>
        <h3>What people asked about</h3>
        @if ($usage['intents'] === [])
            <p class="note">No questions in the last {{ $length }} days.</p>
        @else
            <ul class="asked">
                @foreach ($usage['intents'] as $intent)
                    <li>{{ $intent['label'] }}<b>{{ $intent['count'] }}</b></li>
                @endforeach
            </ul>
        @endif
    </div>
</div>

<dl class="sums">
    @foreach ([
        'Today' => $sum($usage['today']),
        "Last {$length} days" => $sum($usage['total']),
        'Cost, by the gateway’s estimate' => $cost($usage['total']['cost'])." in {$length} days, ".$cost($usage['today']['cost']).' today',
        'Limits for each person' => config('assistant.per_minute', 5)." a minute, {$usage['per_day']} a day",
    ] as $name => $words)
        <div><dt>{{ $name }}</dt><dd>{{ $words }}</dd></div>
    @endforeach
</dl>
<p class="note">It is turned on and off in the server’s .env (ASSISTANT_ENABLED), not here. The counts are kept {{ App\Models\AssistantLog::RETENTION_DAYS }} days.</p>
