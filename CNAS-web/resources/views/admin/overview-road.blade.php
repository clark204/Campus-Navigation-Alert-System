{{-- "The last two weeks" on the admin Overview: one block of sign-ins per campus day on a road, and the student walking to
     today (the look of the portal's day line). Pointing at a day or tapping it shows it under the road (above it on phones,
     which have room for the last week only). resources/js/overview.js; look: resources/css/overview.css.
     Needs $signIns and $newByDay (AdminAnalytics: sign_ins, accounts.new_by_day). --}}
@use('Illuminate\Support\Carbon')
@use('Illuminate\Support\Str')
@php
    $days = collect($signIns['days'])->map(function (array $day) use ($newByDay): array {
        $date = Carbon::parse($day['date']);
        $total = $day['web'] + $day['app'];

        return [
            ...$day,
            'day' => $date,
            'total' => $total,
            'new' => $newByDay[$day['date']] ?? 0,
            // 1240 is too wide for a block: "1.2k".
            'short' => $total < 1000 ? $total : round($total / 1000, 1).'k',
            'where' => match (true) {
                $total === 0 => 'Nobody signed in',
                $day['app'] === 0 => $total === 1 ? 'On the website' : 'All on the website',
                $day['web'] === 0 => $total === 1 ? 'In the app' : 'All in the app',
                default => number_format($day['web']).' on the website, '.number_format($day['app']).' in the app',
            },
        ];
    });
    $today = $days->last()['date'];
    $most = max(1, $days->max('total'));
    $signInCount = fn (int $count): string => $count === 0 ? 'No sign-ins' : number_format($count).' '.Str::plural('sign-in', $count);
    $newCount = fn (int $count): string => number_format($count).' new '.Str::plural('account', $count);

    $change = $signIns['last_7'] - $signIns['previous_7'];
    $against = match (true) {
        $signIns['previous_7'] === 0 => 'none in the 7 days before',
        $change === 0 => 'the same as the 7 days before',
        default => number_format(abs($change)).' '.($change > 0 ? 'more' : 'fewer').' than the 7 days before',
    };
@endphp
<div class="day-line rounded-2xl border border-border bg-surface">
    <div class="flex items-baseline justify-between gap-4">
        <h2 id="sign-ins-heading" class="font-semibold">The last <span class="road-weeks">two weeks</span><span class="road-week">week</span></h2>
        <p class="text-sm text-text-muted">Sign-ins each day</p>
    </div>

    <div class="day-body">
        <div class="day-track road-track" data-road-track style="--now: 1">
            <div class="road-days">
                @foreach ($days as $day)
                    <button type="button" id="day-{{ $day['date'] }}" class="road-day" data-road-day="{{ $day['date'] }}"
                        aria-pressed="{{ $day['date'] === $today ? 'true' : 'false' }}"
                        aria-label="{{ $day['date'] === $today ? 'Today' : $day['day']->format('l, F j') }}: {{ $signInCount($day['total']) }}{{ $day['total'] ? ', '.lcfirst($day['where']) : '' }}{{ $day['new'] ? ', '.$newCount($day['new']) : '' }}"
                        @if ($day['date'] === $today) data-today @endif @if ($day['total'] === 0) data-none @endif style="--share: {{ round($day['total'] / $most, 3) }}">
                        @if ($day['new'])
                            <small>{{ $day['new'] }} joined</small>
                        @endif
                        @if ($day['total'])
                            <b>{{ $day['short'] }}</b>
                        @endif
                        <i></i>
                        <span>@if ($day['date'] === $today) Today @else {{ $day['day']->format('D') }}<span class="road-weeks"> {{ $day['day']->format('j') }}</span> @endif</span>
                    </button>
                @endforeach
            </div>
            <div class="day-road pointer-events-none" aria-hidden="true"><i></i></div>
            <div class="day-walker" data-road-walker aria-hidden="true">
                <div>@include('partials.walking-student')</div>
            </div>
        </div>

        <div class="day-details">
            <div>
                <div>
                    @foreach ($days as $day)
                        <div data-road-detail="{{ $day['date'] }}" @if ($day['date'] !== $today) hidden @endif>
                            <h3>{{ $signInCount($day['total']) }} {{ $day['date'] === $today ? 'today' : 'on '.$day['day']->format('l, F j') }}</h3>
                            <p class="mt-1 text-sm">{{ $day['where'] }}{{ $day['new'] ? ', '.$newCount($day['new']) : '' }}</p>
                        </div>
                    @endforeach
                    <p class="text-sm text-text-muted tabular-nums">
                        {{ number_format($signIns['last_7']) }} in the last 7 days by {{ number_format($signIns['people_7']) }} {{ Str::plural('person', $signIns['people_7']) }}, {{ $against }}
                    </p>
                </div>
                <a href="#user-activity" class="btn btn-soft max-sm:w-full">See who signed in</a>
            </div>
        </div>
    </div>
</div>
