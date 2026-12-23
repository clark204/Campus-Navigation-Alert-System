{{-- "Today" on the portal Home, one partial for every role with classes (students and faculty): the day as one
     road, the classes standing on it, and the student walking to the time it is now. Under it (above it on phones) the class in progress or next; tapping another class shows that one.
     resources/js/day-line.js keeps it on time; without it this is right as of the page load. Look: resources/css/day-line.css.
     Needs ClassSchedules::home(): $todayClasses, $focusClass, $laterClass, $dayHours. Also $role and $scheduleRoute. --}}
@use('App\Enums\UserRole')
@use('App\Services\ClassSchedules')
@use('App\Services\RoomMatcher')
@use('Illuminate\Support\Carbon')
@use('Illuminate\Support\Str')
@php
    $isStudent = $role === UserRole::Student;
    $campusNow = now(ClassSchedules::TIMEZONE);
    $minute = $campusNow->hour * 60 + $campusNow->minute;
    [$firstHour, $lastHour] = $dayHours;
    $share = fn (int $minute): float => round(max(0, min(1, ($minute / 60 - $firstHour) / ($lastHour - $firstHour))), 4);
    $clock = fn (string $time): string => Carbon::createFromFormat('H:i', $time)->format('g:i A');
    $count = $todayClasses->count();

    $main = 'btn btn-primary text-base max-sm:w-full';
    $soft = 'btn btn-soft text-base max-sm:w-full';
@endphp
<section class="day-line rounded-2xl border border-border bg-surface" aria-labelledby="day-heading" data-day-line
    data-date="{{ $campusNow->toDateString() }}" data-from="{{ $firstHour * 60 }}" data-to="{{ $lastHour * 60 }}"
    data-map-url="{{ route('api.map') }}" style="--hours: {{ $lastHour - $firstHour }}; --now: {{ $share($minute) }}">
    <div class="flex items-baseline justify-between gap-4">
        <h2 id="day-heading" class="font-semibold">{{ $campusNow->format('l') }}, {{ $count ? $count.' '.Str::plural('class', $count) : 'no classes' }}</h2>
        <a href="{{ route("{$scheduleRoute}.index") }}"
            class="shrink-0 text-sm font-semibold text-primary underline decoration-secondary/60 underline-offset-4 transition hover:decoration-primary">
            {{ $isStudent ? 'My schedule' : 'My classes' }}
        </a>
    </div>

    <div class="day-body">
        <div class="day-track">
            <div class="day-road" aria-hidden="true"><i></i></div>
            @for ($hour = $firstHour; $hour <= $lastHour; $hour += 2)
                <span class="day-hour" aria-hidden="true" style="--at: {{ $share($hour * 60) }}">{{ Carbon::createFromTime($hour % 24)->format('g A') }}</span>
            @endfor

            @foreach ($todayClasses as $class)
                <button type="button" class="day-class" data-day-class="{{ $class->id }}" aria-pressed="{{ $class->is($focusClass) ? 'true' : 'false' }}"
                    data-subject="{{ $class->subject }}" data-from="{{ $class->startMinute() }}" data-to="{{ $class->endMinute() }}"
                    data-state="{{ $class->endMinute() <= $minute ? 'done' : ($class->startMinute() <= $minute ? 'now' : 'later') }}"
                    style="--from: {{ $share($class->startMinute()) }}; --to: {{ $share($class->endMinute()) }}">
                    <b>{{ $class->subject }}</b>
                    <small>{{ $class->room?->name ?? $class->room_text }}</small>
                    <small class="day-time">{{ $class->timeLabel() }}</small>
                    <small class="day-time-short">{{ $clock($class->starts_at) }}</small>
                </button>
            @endforeach

            <div class="day-walker" data-day-walker aria-hidden="true">
                <div>
                    <span data-day-clock>{{ $campusNow->format('g:i A') }}</span>
                    @include('partials.walking-student')
                </div>
            </div>
        </div>

        <div class="day-details" data-day-details>
            @foreach ($todayClasses as $class)
                <div data-day-detail="{{ $class->id }}" @if (! $class->is($focusClass)) hidden @endif>
                    <div>
                        <h3 data-day-about>
                            @if ($class->endMinute() <= $minute)
                                {{ $class->subject }} is finished
                            @elseif ($class->startMinute() <= $minute)
                                {{ $class->subject }} until {{ $clock($class->ends_at) }}
                            @else
                                {{ $class->subject }} starts at {{ $clock($class->starts_at) }}
                            @endif
                        </h3>
                        <p class="text-sm text-text-muted tabular-nums">{{ $class->timeLabel() }}{{ $class->section ? ", {$class->section}" : '' }}</p>
                        @include('portal.class-room', ['class' => $class])
                        @if ($class->room)
                            {{-- "65 m from the Entrance Gate, about 1 min walk", filled in from the campus map. --}}
                            <p class="min-h-5 text-sm text-text-muted tabular-nums" data-day-walk="{{ $class->room->code }}"></p>
                        @endif
                    </div>
                    @if ($class->room)
                        <a href="{{ route('navigate', ['to' => $class->room->code]) }}" class="{{ $main }}">Directions to {{ $class->room->name }}</a>
                    @elseif (RoomMatcher::isRoom($class->room_text))
                        <a href="{{ route('navigate') }}" class="{{ $soft }}">Open campus map</a>
                    @endif
                </div>
            @endforeach

            @if ($laterClass)
                @php($later = $laterClass['class'])
                <div data-day-detail="rest" @if ($focusClass) hidden @endif>
                    <div>
                        <h3>{{ $count ? 'That’s all for today' : 'No classes today' }}</h3>
                        <p class="text-sm text-text-muted tabular-nums">{{ $laterClass['when'] }}: {{ $later->subject }} at {{ $clock($later->starts_at) }}</p>
                        @include('portal.class-room', ['class' => $later])
                    </div>
                    @if ($later->room)
                        <a href="{{ route('navigate', ['to' => $later->room->code]) }}" class="{{ $soft }}">Directions to {{ $later->room->name }}</a>
                    @endif
                </div>
            @else
                <div>
                    <div>
                        <h3>Your day starts with {{ $isStudent ? 'a schedule' : 'your classes' }}</h3>
                        <p class="text-sm text-text-muted">
                            {{ $isStudent
                                ? 'Upload your COR and your classes land on this line, with directions to each room.'
                                : 'Add the classes you teach to see your next one and get directions to its room.' }}
                        </p>
                    </div>
                    @if ($isStudent)
                        <a href="{{ route('student.schedule.import') }}" class="{{ $main }}">Import from COR</a>
                    @endif
                    <a href="{{ route("{$scheduleRoute}.create") }}" class="{{ $isStudent ? $soft : $main }}">Add a class</a>
                </div>
            @endif
        </div>
    </div>
</section>
