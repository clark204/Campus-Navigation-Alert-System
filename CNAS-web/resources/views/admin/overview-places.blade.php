{{-- "Where people go" on the admin Overview: the top three rooms people start directions to, on the campus drawn by
     resources/js/places-map.js (pointing at a room draws the walk to it), and how big the map is.
     Look: resources/css/overview.css. Needs $places (AdminAnalytics) and $mapCounts. --}}
@use('Illuminate\Support\Str')
<div class="people-go" data-map-url="{{ route('api.map') }}">
    <div class="flex items-baseline justify-between gap-4 px-5 pt-5">
        <h2 id="places-heading" class="font-semibold">Where people go</h2>
        <a href="{{ route('admin.map.index') }}" class="shrink-0 py-1 text-sm font-semibold underline decoration-secondary underline-offset-4 transition hover:decoration-white">Map data</a>
    </div>

    <div data-places-map data-always>
        <div class="places-campus" data-places-campus aria-hidden="true"><svg class="walk-map"></svg></div>
    </div>

    @if ($places['started'] === [])
        <p class="px-5 pb-5 text-sm text-white/75">No one has started directions to a room yet</p>
    @else
        <ul class="pb-3 text-sm" aria-label="Rooms people start directions to">
            @foreach (array_slice($places['started'], 0, 3) as $place)
                <li class="people-go-room" data-place="{{ $place['code'] }}" data-saved>
                    <a href="{{ route('navigate', ['to' => $place['code']]) }}" class="min-w-0 truncate font-semibold" title="{{ $place['name'] }}" data-place-name>{{ $place['name'] }}</a>
                    <span class="shrink-0 text-white/75 tabular-nums">{{ number_format($place['count']) }} {{ Str::plural('person', $place['count']) }}</span>
                </li>
            @endforeach
        </ul>
    @endif
    @if ($places['saved'] !== [])
        <p class="px-5 pb-4 text-sm text-white/75">Saved most: {{ collect($places['saved'])->take(3)->pluck('name')->join(', ', ' and ') }}</p>
    @endif

    <dl class="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-white/15 px-5 py-3.5 text-sm">
        @foreach ($mapCounts as $label => $count)
            <div class="flex flex-row-reverse items-baseline gap-1">
                <dt class="text-white/75">{{ Str::lower($label) }}</dt>
                <dd class="font-semibold tabular-nums">{{ $count }}</dd>
            </div>
        @endforeach
    </dl>
</div>
