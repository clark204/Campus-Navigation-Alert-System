{{-- One place on the Saved places page. The whole row opens directions ("Go" is stretched over it). Needs $room (Room with
     `building`) and $isSaved: true = with Remove, false = a recent place (`pivot->used_at`), with Save when $canSave. --}}
@use('Illuminate\Support\Carbon')
@php
    $usedAt = $isSaved ? null : Carbon::parse($room->pivot->used_at);
    $icon = 'relative z-1 grid size-11 place-items-center rounded-lg text-text-muted transition';
@endphp
<li class="places-row" data-place="{{ $room->code }}" @if ($isSaved) data-saved @endif>
    <div class="min-w-0">
        <p class="text-sm font-semibold wrap-anywhere" data-place-name>{{ $room->name }}</p>
        <p class="text-xs leading-relaxed text-text-muted wrap-anywhere">
            {{ $room->locationLabel() }}@if ($usedAt), <time datetime="{{ $usedAt->toIso8601String() }}">{{ $usedAt->diffForHumans(short: true) }}</time>@endif
        </p>
        <p class="min-h-5 text-xs leading-relaxed text-primary tabular-nums" data-place-walk></p>
    </div>

    @if ($isSaved)
        <form method="POST" action="{{ route('places.unsave', $room) }}">
            @csrf
            @method('DELETE')
            <button type="submit" aria-label="Remove {{ $room->name }} from saved places" title="Remove" class="{{ $icon }} hover:bg-red-50 hover:text-red-700">
                <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                </svg>
            </button>
        </form>
    @elseif ($canSave)
        <form method="POST" action="{{ route('places.save', $room) }}">
            @csrf
            <button type="submit" aria-label="Save {{ $room->name }}" title="Save" class="{{ $icon }} hover:bg-secondary/15 hover:text-primary">
                <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M6 4h12v17l-6-4-6 4z" />
                </svg>
            </button>
        </form>
    @endif

    @include('portal.go-button', ['goTo' => $room, 'goWhere' => $room->locationLabel(), 'goClass' => 'px-3 text-sm'])
</li>
