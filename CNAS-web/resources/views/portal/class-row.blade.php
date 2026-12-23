{{-- One class of the week (portal/schedule-page): subject, time, room, "Go" (directions) when the room is on the map, and
     Edit. The same markup is a row in the day list and a block in the timetable: css/week.css places it.
     Needs $class (ClassSchedule with `room`), $scheduleRoute (student.schedule or faculty.classes), $slot
     (ClassSchedules::timetable: its lane and how many share its width), $firstHour, and $nowMinute: the campus time when
     it is this class's day, or null. --}}
@use('App\Services\RoomMatcher')
@php
    $place = match (true) {
        $class->room !== null => 'map',
        RoomMatcher::isOnline($class->room_text) => 'online',
        RoomMatcher::isRoom($class->room_text) => 'unmapped',
        default => 'tba',
    };
    $hours = fn (int $minute): float => round($minute / 60 - $firstHour, 4);
    $isNow = $nowMinute !== null && $class->startMinute() <= $nowMinute && $nowMinute < $class->endMinute();
@endphp
<li class="class-slot" style="--start: {{ $hours($class->startMinute()) }}; --end: {{ $hours($class->endMinute()) }}; --lane: {{ $slot['lane'] }}; --lanes: {{ $slot['lanes'] }}">
    <div class="class-card" data-place="{{ $place }}" @if ($isNow) data-now @endif
        @if ($nowMinute !== null) data-today-class data-from="{{ $class->startMinute() }}" data-to="{{ $class->endMinute() }}" @endif>
        <p class="class-name" title="{{ trim("{$class->subject} {$class->section}") }}">
            {{ $class->subject }}
            @if ($class->section)
                <span>{{ $class->section }}</span>
            @endif
        </p>
        <p class="class-time"><span class="class-now">Now</span>{{ $class->timeLabel() }}</p>
        <div class="class-place">
            @include('portal.class-room', ['class' => $class])
        </div>

        @includeWhen($class->room, 'portal.go-button', ['goTo' => $class->room])

        <a href="{{ route("{$scheduleRoute}.edit", $class) }}" aria-label="Edit {{ $class->subject }}, {{ $class->day->label() }} {{ $class->timeLabel() }}" title="Edit" class="class-edit">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.8zM14 6.5l3 3" />
            </svg>
        </a>
    </div>
</li>
