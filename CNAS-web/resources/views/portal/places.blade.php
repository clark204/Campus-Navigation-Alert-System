{{-- "Where to?" on the portal Home: saved and recent places, the user's college and the offices in one box with tabs
     (resources/js/place-tabs.js). It opens on the first tab with something in it. From view composers in
     AppServiceProvider: $savedPlaces, $recentPlaces, $collegeRooms (by building, IT college only) and $offices.
     Needs $savedPlacesUrl; $onMap: it stands beside the map (staff, portal/places-map). Closed tabs stay searchable with the browser's "Find in page". --}}
@php
    $tabs = collect([
        'saved' => ['Saved', $savedPlaces],
        'recent' => ['Recent', $recentPlaces],
        'college' => ['My college', $collegeRooms->flatten(1)],
        'offices' => ['Offices', $offices],
    ])->reject(fn (array $tab, string $key) => $key === 'college' && $tab[1]->isEmpty());
    $open = $tabs->search(fn (array $tab) => $tab[1]->isNotEmpty()) ?: 'saved';
    $link = 'mt-2 inline-flex min-h-11 items-center px-2 text-sm font-semibold text-primary underline decoration-secondary/60 underline-offset-4 transition hover:decoration-primary';
@endphp
<section class="min-w-0 rounded-2xl border border-border bg-surface p-5" aria-labelledby="places-heading">
    <h2 id="places-heading" class="font-semibold">Where to?</h2>

    <div class="-mx-1 mt-2 flex gap-0.5 overflow-x-auto p-1 [scrollbar-width:none]" role="tablist" aria-labelledby="places-heading" data-place-tabs>
        @foreach ($tabs as $key => [$label])
            <button type="button" role="tab" id="places-tab-{{ $key }}" aria-controls="places-{{ $key }}"
                aria-selected="{{ $key === $open ? 'true' : 'false' }}" @if ($key !== $open) tabindex="-1" @endif
                class="relative min-h-11 flex-none rounded-xl px-2.5 text-sm font-semibold text-text-muted transition-colors after:absolute after:inset-x-2.5 after:bottom-1.5 after:hidden after:border-b-2 after:border-secondary hover:text-primary focus-visible:outline-offset-0 sm:px-3 sm:after:inset-x-3 aria-selected:bg-primary aria-selected:text-white aria-selected:after:block">
                {{ $label }}
            </button>
        @endforeach
    </div>

    @foreach ($tabs as $key => [$label, $rooms])
        <div role="tabpanel" id="places-{{ $key }}" aria-labelledby="places-tab-{{ $key }}" @if ($key !== $open) hidden="until-found" @endif>
            @if ($rooms->isNotEmpty())
                <ul class="pt-1">
                    @foreach ($rooms as $room)
                        @include('portal.place-row', ['room' => $room, 'kind' => in_array($key, ['saved', 'recent'], true) ? $key : 'room'])
                    @endforeach
                </ul>
                @if ($key === 'saved')
                    <a href="{{ $savedPlacesUrl }}" class="{{ $link }}">All saved places</a>
                @elseif ($key === 'recent')
                    <a href="{{ $savedPlacesUrl }}#recent" class="{{ $link }}">All recent places</a>
                @endif
            @elseif ($key === 'saved')
                <p class="px-2 pt-3 text-sm text-text-muted">No saved places yet. Open a room on the campus map and tap Save to keep it here.</p>
                <a href="{{ route('navigate') }}" class="{{ $link }}">Open the campus map</a>
            @elseif ($key === 'recent')
                <p class="px-2 pt-3 text-sm text-text-muted">Places you start directions to show up here, so you can go back with one tap.</p>
            @else
                <p class="px-2 pt-3 text-sm text-text-muted">No offices are on the campus map yet.</p>
            @endif
        </div>
    @endforeach
</section>
