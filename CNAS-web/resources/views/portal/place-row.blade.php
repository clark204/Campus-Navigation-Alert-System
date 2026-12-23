{{-- One place: tapping it opens walking directions. Needs $room (Room with `building`) and $kind ('saved', 'recent', or
     'room' for any other room on the map; a recent room carries `pivot->used_at`). $onMap: the list stands beside a map
     that shows the row's place and fills in the walk to it (js/places-map.js). --}}
@php
    $saved = $kind === 'saved';
    $usedAt = $kind !== 'recent' ? null : \Illuminate\Support\Carbon::parse($room->pivot->used_at);
@endphp
<li class="flex items-center gap-2" @if ($onMap ?? false) data-place="{{ $room->code }}" @if ($saved) data-saved @endif @endif>
    <a href="{{ route('navigate', ['to' => $room->code]) }}" aria-label="Directions to {{ $room->name }}, {{ $room->locationLabel() }}"
        class="group flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-3 transition in-data-shown:bg-[#F6F0E4] hover:bg-bg-light focus-visible:bg-bg-light focus-visible:ring-4 focus-visible:ring-secondary/40 focus-visible:outline-none">
        <span @class([
            'flex size-10 shrink-0 items-center justify-center rounded-xl',
            'bg-secondary/20 text-secondary-hover' => $saved,
            'bg-primary/10 text-primary' => ! $saved,
        ])>
            <svg class="size-4.5" viewBox="0 0 24 24" fill="{{ $saved ? 'currentColor' : 'none' }}" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                @if ($saved)
                    <path d="M6 4h12v17l-6-4-6 4z" />
                @elseif ($kind === 'room')
                    <path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12zm0-9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />
                @else
                    <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-13v4l3 2" />
                @endif
            </svg>
        </span>
        <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-semibold group-hover:text-primary" title="{{ $room->name }}" data-place-name>{{ $room->name }}</span>
            <span class="mt-0.5 block text-xs leading-relaxed text-text-muted wrap-anywhere">{{ $room->locationLabel() }}</span>
            @if ($onMap ?? false)
                <span class="block min-h-5 text-xs leading-relaxed text-primary tabular-nums" data-place-walk></span>
            @endif
        </span>
        @if ($usedAt)
            <time datetime="{{ $usedAt->toIso8601String() }}" class="shrink-0 text-xs text-text-muted">{{ $usedAt->diffForHumans(short: true) }}</time>
        @endif
        <svg class="size-4 shrink-0 text-text-muted group-hover:text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m9 5 7 7-7 7" />
        </svg>
    </a>
</li>
