{{-- "Go": walking directions to a room on the map, on a class (portal/class-row, portal/coming-up) or a saved place
     (portal/saved-place). Needs $goTo (Room). $goWhere: the building, said after the name by a screen reader.
     $goClass: its size, except on the timetable, where css/week.css sets it. Look: .class-go in css/week.css. --}}
<a href="{{ route('navigate', ['to' => $goTo->code]) }}" aria-label="Go: directions to {{ $goTo->name }}{{ isset($goWhere) ? ", {$goWhere}" : '' }}" class="class-go {{ $goClass ?? '' }}">
    <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M20 4 3.5 10.5l7 3 3 7z" />
    </svg>
    Go
</a>
