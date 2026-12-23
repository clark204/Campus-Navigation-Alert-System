{{-- Past alerts on Admin > Emergency alerts: All, Real or Drills, a search and three lists to narrow it, then the alerts
     by campus day, newest first. Each opens its report (admin.alerts.show). Look: resources/css/alerts-page.css.
     Needs $history (paginated, with help_count), $kindCounts, $filters, $filtering, $months, $types, $severities, and
     $activeAlert (listed too, so its report can be opened). --}}
@use('App\Enums\AlertResolution')
@php
    $campus = fn ($time) => $time->copy()->timezone('Asia/Manila');
    $thisYear = $campus(now())->year;
    $others = array_filter(['q' => $filters['q'], 'type' => $filters['type'], 'severity' => $filters['severity'], 'month' => $filters['month']]);
    $tabs = [
        ['All', null, array_sum($kindCounts)],
        ['Real', 'real', $kindCounts['real']],
        ['Drills', 'drill', $kindCounts['drill']],
    ];
@endphp
<section aria-labelledby="history-heading" class="min-w-0 rounded-2xl border border-border bg-surface p-5 sm:p-7">
    <h2 id="history-heading" class="scroll-mt-24 text-lg font-semibold">{{ $activeAlert ? 'All alerts' : 'Past alerts' }}</h2>

    <div class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <nav aria-label="Kind of alert" class="alert-tabs">
            @foreach ($tabs as [$label, $kind, $count])
                <a href="{{ route('admin.alerts.index', array_filter([...$others, 'kind' => $kind])) }}#history-heading" @if ($filters['kind'] === $kind) aria-current="true" @endif>{{ $label }} <span class="tabular-nums">{{ $count }}</span></a>
            @endforeach
        </nav>
        <form method="GET" action="{{ route('admin.alerts.index') }}#history-heading" role="search" aria-label="Filter the alerts" class="alert-filter">
            @if ($filters['kind'])
                <input type="hidden" name="kind" value="{{ $filters['kind'] }}">
            @endif
            <input name="q" type="search" value="{{ $filters['q'] }}" maxlength="100" placeholder="Search title or message" aria-label="Search title or message" class="login-input">
            <select name="month" aria-label="Month" class="login-input">
                <option value="">All months</option>
                @foreach ($months as $month => $name)
                    <option value="{{ $month }}" @selected($filters['month'] === $month)>{{ $name }}</option>
                @endforeach
            </select>
            <select name="type" aria-label="Kind of emergency" class="login-input">
                <option value="">All kinds</option>
                @foreach ($types as $type)
                    <option value="{{ $type->value }}" @selected($filters['type'] === $type->value)>{{ $type->label() }}</option>
                @endforeach
            </select>
            <select name="severity" aria-label="Level" class="login-input">
                <option value="">All levels</option>
                @foreach ($severities as $severity)
                    <option value="{{ $severity->value }}" @selected($filters['severity'] === $severity->value)>{{ $severity->label() }}</option>
                @endforeach
            </select>
            <button type="submit" class="btn btn-soft">Filter</button>
        </form>
    </div>

    @if ($filtering && $history->isNotEmpty())
        <p class="mt-4 text-sm text-text-muted" role="status">
            {{ $history->total() }} {{ $history->total() === 1 ? 'alert matches' : 'alerts match' }} the filters.
            <a href="{{ route('admin.alerts.index') }}#history-heading" class="font-semibold text-primary underline underline-offset-4">Clear the filters</a>
        </p>
    @endif

    @if ($history->isEmpty())
        <div class="mt-5 border-t border-border py-8 text-sm text-text-muted">
            @if ($filtering)
                <p class="text-base font-semibold text-text-primary">No alerts match these filters</p>
                <p class="mt-1">Try another month or kind, or <a href="{{ route('admin.alerts.index') }}#history-heading" class="font-semibold text-primary underline underline-offset-4">clear the filters</a>.</p>
            @else
                <p class="text-base font-semibold text-text-primary">No alerts have been sent yet</p>
                <p class="mt-1">Each alert and drill shows here with who needed help and how it ended.</p>
            @endif
        </div>
    @else
        <div class="mt-5">
            @foreach ($history->getCollection()->groupBy(fn ($alert) => $campus($alert->sent_at)->toDateString()) as $day => $alerts)
                @php($date = $campus($alerts->first()->sent_at))
                <section class="alert-day" aria-labelledby="day-{{ $day }}">
                    <h3 id="day-{{ $day }}"><time datetime="{{ $day }}">{{ $date->format($date->year === $thisYear ? 'D, M j' : 'D, M j, Y') }}</time></h3>
                    <ol>
                        @foreach ($alerts as $alert)
                            <li style="--level: {{ $alert->severity->color() }}">
                                <a href="{{ route('admin.alerts.show', $alert) }}">
                                    <span class="alert-log-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="{{ $alert->type->label() }}"><path d="{{ $alert->type->icon() }}" /></svg></span>
                                    <span class="min-w-0">
                                        <span class="font-semibold wrap-anywhere">{{ $alert->title }}</span>
                                        @if ($alert->is_drill)
                                            <span class="ml-1 rounded bg-hazard/25 px-1.5 py-0.5 text-xs font-semibold text-stone-800">Drill</span>
                                        @endif
                                        <span class="block text-sm text-text-muted">
                                            <time datetime="{{ $alert->sent_at->toIso8601String() }}">{{ $campus($alert->sent_at)->format('g:i A') }}</time>, {{ $alert->severity->label() }}@if ($alert->hasLocation()), {{ $alert->locationLabel() }}@endif
                                        </span>
                                    </span>
                                    <span class="alert-end">
                                        @if ($alert->help_count > 0)
                                            <span class="block font-semibold text-alarm">{{ $alert->help_count }} asked for help</span>
                                        @endif
                                        @if ($alert->isActive())
                                            <span class="rounded-full bg-alarm px-2.5 py-0.5 text-xs font-semibold text-white">Active now</span>
                                        @else
                                            <span @class(['font-semibold text-text-primary' => $alert->resolution === AlertResolution::FalseAlarm])>{{ $alert->resolution?->label() ?? 'Ended' }}</span>@if ($alert->lastedLabel()), over in {{ Str::lcfirst($alert->lastedLabel()) }}@endif
                                        @endif
                                    </span>
                                </a>
                            </li>
                        @endforeach
                    </ol>
                </section>
            @endforeach
        </div>
        @if ($history->hasPages())
            <div class="mt-2 border-t border-border pt-5">{{ $history->fragment('history-heading')->links() }}</div>
        @endif
    @endif
</section>
