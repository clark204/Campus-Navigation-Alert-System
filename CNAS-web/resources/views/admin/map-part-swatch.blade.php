{{-- A part of the campus as it looks on the map, small. Needs $part: building, room, walkway, gate or stair. --}}
<svg viewBox="0 0 24 24" aria-hidden="true">
    @switch($part)
        @case('building')
            <path d="M4 9.5 12 5l8 4.5v7L12 21l-8-4.5z" fill="#8f372c" /><path d="M4 9.5 12 5l8 4.5-8 4.5z" fill="#b5483a" />
            @break
        @case('room')
            <circle cx="12" cy="12" r="6" fill="#581825" stroke="#fff" stroke-width="2" /><circle cx="12" cy="12" r="7.5" fill="none" stroke="#581825" />
            @break
        @case('walkway')
            <path d="M4 18 11 11l3 3 6-7" fill="none" stroke="#a8d08d" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" /><path d="M4 18 11 11l3 3 6-7" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
            @break
        @case('gate')
            <path d="M5 20V7m14 13V7M5 10h14" fill="none" stroke="#C59B27" stroke-width="3" stroke-linecap="round" />
            @break
        @case('stair')
            <path d="M4 19h4v-4h4v-4h4V7h4" fill="none" stroke="#581825" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
            @break
    @endswitch
</svg>
