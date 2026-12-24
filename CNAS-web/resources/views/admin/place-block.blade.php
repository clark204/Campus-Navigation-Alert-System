{{-- A place as a small block, as high as its floors, with floor $lit in gold (a room's). Places on the ground are flat.
     Needs $building. --}}
@use('App\Enums\BuildingType')
@php
    $height = 6.5 * max(1, (int) $building->floors);
    $size = max(40, $height + 16);
    $top = isset($lit) ? 29 - 6.5 * min($lit, max(1, (int) $building->floors)) : null;
@endphp
<span class="bldg-block" aria-hidden="true">
    @if ($building->type === BuildingType::Building)
        <svg viewBox="{{ 20 - $size / 2 }} {{ 29 - $height / 2 - $size / 2 }} {{ $size }} {{ $size }}">
            <path d="M6 {{ 29 - $height }}v{{ $height }}l14 7v-{{ $height }}z" fill="#8f372c" /><path d="M34 {{ 29 - $height }}v{{ $height }}l-14 7v-{{ $height }}z" fill="#74291f" /><path d="M6 {{ 29 - $height }}l14-7 14 7-14 7z" fill="#c9604f" />
            @if ($top !== null)
                <path d="M6 {{ $top }}v6.5l14 7v-6.5z" fill="#F0B429" /><path d="M34 {{ $top }}v6.5l-14 7v-6.5z" fill="#CF9414" />
            @endif
            @for ($floor = 1; $floor < $building->floors; $floor++)
                <path d="M6 {{ 29 - 6.5 * $floor }}l14 7 14-7" fill="none" stroke="#e9a99c" stroke-width="1.2" stroke-linejoin="round" />
            @endfor
        </svg>
    @else
        <svg viewBox="0 5 40 40"><path d="m6 25 14 7 14-7-14-7z" stroke-linejoin="round" @if ($building->type === BuildingType::Evacuation) fill="#5fae5a" stroke="#43883f" @else fill="#e4d8c6" stroke="#b9a98f" @endif /></svg>
    @endif
</span>
