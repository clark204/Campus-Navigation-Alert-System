{{-- "My schedule" (students) or "My classes" (faculty): the current term's classes. With room for it a timetable, Monday
     to Saturday across and the hours down; narrower the days stack, today first. One markup for both: css/week.css, and
     js/week.js keeps the time. Needs $days (day value => classes), $today (Weekday), $nowMinute (campus time),
     $timetable (ClassSchedules::timetable), $term, $hasClasses, and from Portal\ClassScheduleController::portal():
     $scheduleRoute (student.schedule or faculty.classes), $scheduleName, $isStudent (only students can import a COR). --}}
@extends('layout.portal-layout')
@use('App\Enums\Weekday')
@use('App\Services\ClassSchedules')
@use('Illuminate\Support\Carbon')
@use('Illuminate\Support\Str')

@section('title', $scheduleName)
@section('heading', $scheduleName)

@section('content.portal')
    <div class="flex flex-col gap-6">
        <div class="flex flex-wrap items-end justify-between gap-4">
            @include('portal.page-title', [
                'title' => $scheduleName,
                'lead' => $term?->label() ?? 'No current term yet',
            ])

            @if ($hasClasses)
                <div class="flex flex-wrap gap-2">
                    <a href="{{ route("{$scheduleRoute}.create") }}" class="btn btn-primary">
                        <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                        Add a class
                    </a>
                    @if ($isStudent)
                        <a href="{{ route('student.schedule.import') }}" class="btn btn-soft">
                            <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4m-4 4 4-4 4 4M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" /></svg>
                            Import from COR
                        </a>
                    @endif
                </div>
            @endif
        </div>

        @if (! $hasClasses)
            <section aria-labelledby="empty-heading" class="rounded-2xl border border-border bg-surface p-5 sm:p-8">
                <h2 id="empty-heading" class="text-lg font-semibold">No classes yet</h2>
                <p class="mt-1 max-w-prose text-sm text-text-muted">
                    @if ($isStudent)
                        Import your COR to fill in your whole week at once, or add your classes one at a time.
                    @else
                        Add the classes you teach this term, one meeting at a time (a class that meets twice a week is added twice).
                    @endif
                    Each class with a room on the campus map gets a Go button for walking directions.
                </p>
                <div class="mt-5 flex flex-wrap gap-2">
                    @if ($isStudent)
                        <a href="{{ route('student.schedule.import') }}" class="btn btn-primary">Import from COR</a>
                        <a href="{{ route("{$scheduleRoute}.create") }}" class="btn btn-soft">Add a class</a>
                    @else
                        <a href="{{ route("{$scheduleRoute}.create") }}" class="btn btn-primary">Add your first class</a>
                    @endif
                </div>
            </section>
        @else
            @php
                [$firstHour, $lastHour] = $timetable['hours'];
                // A day needs more width when classes overlap, and less when it is free.
                $widths = $days->map(fn ($classes): float => $classes->isEmpty()
                    ? 0.7
                    : 0.5 + $classes->max(fn ($class) => $timetable['slots'][$class->id]['lanes']) / 2);
                $columns = $widths->map(fn (float $width): string => "minmax(0, {$width}fr)")->join(' ');
                // Short classes, three at once or seven full days: the timetable needs a wider page (css/week.css).
                $isDense = $timetable['shortest'] <= 1 || $widths->max() >= 2 || $widths->sum() > 7;
            @endphp
            <div class="week" data-week @if ($isDense) data-dense @endif data-date="{{ now(ClassSchedules::TIMEZONE)->toDateString() }}"
                data-from="{{ $firstHour * 60 }}" data-to="{{ $lastHour * 60 }}">
                <nav class="week-jump" aria-label="Jump to a day">
                    @foreach ($days as $dayValue => $classes)
                        @php
                            $day = Weekday::from($dayValue);
                        @endphp
                        <a href="#day-{{ $dayValue }}" @if ($day === $today) aria-current="date" @endif @if ($classes->isEmpty()) data-empty @endif>
                            <span><span aria-hidden="true">{{ substr($day->label(), 0, 3) }}</span><span class="sr-only">{{ $day->label() }},</span></span>
                            <small>{{ $classes->count() }}<span class="sr-only"> {{ Str::plural('class', $classes->count()) }}</span></small>
                        </a>
                    @endforeach
                </nav>

                <div class="week-grid" style="--hours: {{ $lastHour - $firstHour }}; --shortest: {{ $timetable['shortest'] }}; --columns: {{ $columns }}">
                    <div class="week-hours" aria-hidden="true">
                        @for ($hour = $firstHour; $hour < $lastHour; $hour++)
                            <span style="--at: {{ $hour - $firstHour }}">{{ Carbon::createFromTime($hour)->format('g A') }}</span>
                        @endfor
                    </div>

                    @foreach ($days as $dayValue => $classes)
                        @php
                            $day = Weekday::from($dayValue);
                            $isToday = $day === $today;
                        @endphp
                        <section class="week-day" aria-labelledby="day-{{ $dayValue }}" @if ($isToday) aria-current="date" @endif>
                            <header>
                                <h2 id="day-{{ $dayValue }}">
                                    {{ $day->label() }}
                                    @if ($isToday)
                                        <span class="week-today">Today</span>
                                    @endif
                                </h2>
                                <p>{{ $classes->isEmpty() ? 'No classes' : $classes->count().' '.Str::plural('class', $classes->count()) }}</p>
                            </header>
                            <div class="week-lane">
                                @if ($isToday)
                                    <i class="week-now" data-week-now aria-hidden="true" style="--now: {{ round($nowMinute / 60 - $firstHour, 4) }}"
                                        @if ($nowMinute < $firstHour * 60 || $nowMinute > $lastHour * 60) hidden @endif></i>
                                @endif
                                @if ($classes->isNotEmpty())
                                    <ul>
                                        @foreach ($classes as $class)
                                            @include('portal.class-row', [
                                                'class' => $class,
                                                'slot' => $timetable['slots'][$class->id],
                                                'nowMinute' => $isToday ? $nowMinute : null,
                                            ])
                                        @endforeach
                                    </ul>
                                @endif
                            </div>
                        </section>
                    @endforeach
                </div>
            </div>
        @endif
    </div>
@endsection
