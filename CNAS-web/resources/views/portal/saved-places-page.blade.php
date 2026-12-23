{{-- Portal "Saved places" (Portal\SavedPlacesController): the user's saved and recent places beside a map of the campus with a
     pin for each, the walk there from the Entrance Gate and how long it takes (js/places-map.js, css/places.css). Without
     the map the list works the same. Places are saved with "Save" on the /navigate directions card or here from Recent;
     recent ones are added by its Start. --}}
@extends('layout.portal-layout')
@use('App\Services\RecentPlaces')

@section('title', 'Saved places')
@section('heading', 'Saved places')

@section('content.portal')
    <div class="flex flex-col gap-6">
        <div class="flex flex-wrap items-end justify-between gap-4">
            @include('portal.page-title', [
                'title' => 'Saved places',
                'lead' => 'Your rooms on campus, and the walk to each one from the Entrance Gate.',
            ])
            @if ($savedPlaces->isNotEmpty())
            <a href="{{ route('navigate') }}"
                class="btn btn-soft max-sm:hidden">
                <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 4-6 2.5v13L9 17l6 3 6-2.5v-13L15 7zm0 0v13m6-10v13" /></svg>
                Open campus map
            </a>
            @endif
        </div>

        <div class="places" data-places data-map-url="{{ route('api.map') }}">
            <div class="places-layout">
                @if ($savedPlaces->isNotEmpty() || $recentPlaces->isNotEmpty())
                    @include('portal.places-map')
                @endif

                <div class="flex min-w-0 flex-col gap-6">
                    <section aria-labelledby="saved-heading" class="rounded-2xl border border-border bg-surface p-5">
                        <h2 id="saved-heading" class="flex items-baseline justify-between gap-3 font-semibold">
                            Saved
                            @if ($savedPlaces->isNotEmpty())
                                <span class="text-sm font-normal text-text-muted tabular-nums">{{ $savedPlaces->count() }} {{ Str::plural('place', $savedPlaces->count()) }}</span>
                            @endif
                        </h2>
                        @if ($savedPlaces->isEmpty())
                            {{-- How saving works, shown as the steps it takes. --}}
                            <p class="mt-2 text-sm text-text-muted">Nothing saved yet. To save a place:</p>
                            <ol class="mt-4 flex flex-col gap-3 text-sm">
                                @foreach (['Open the campus map.', 'Choose the room as your destination.', 'Tap Save next to “Where to?”.'] as $step)
                                    <li class="flex items-center gap-3">
                                        <span class="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">{{ $loop->iteration }}</span>
                                        {{ $step }}
                                    </li>
                                @endforeach
                            </ol>
                            <a href="{{ route('navigate') }}"
                                class="btn btn-primary mt-5 max-sm:w-full">
                                Open the campus map
                            </a>
                        @else
                            <ul class="places-list">
                                @foreach ($savedPlaces as $room)
                                    @include('portal.saved-place', ['room' => $room, 'isSaved' => true])
                                @endforeach
                            </ul>
                        @endif
                    </section>

                    <section id="recent" aria-labelledby="recent-heading" class="scroll-mt-20 rounded-2xl border border-border bg-surface p-5">
                        <div class="flex min-h-6 items-center justify-between gap-3">
                            <h2 id="recent-heading" class="font-semibold">Recent</h2>
                            @if ($recentPlaces->isNotEmpty())
                                <form method="POST" action="{{ route('places.recent.clear') }}" data-confirm="Clear your recent places? Your saved places stay.">
                                    @csrf
                                    @method('DELETE')
                                    <button type="submit"
                                        class="-my-2.5 -mr-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-text-muted transition hover:bg-red-50 hover:text-red-700">
                                        Clear recent
                                    </button>
                                </form>
                            @endif
                        </div>
                        @if ($recentPlaces->isEmpty())
                            <p class="mt-2 text-sm text-text-muted">Places you start directions to show up here. Only your last {{ RecentPlaces::KEEP }} are kept.</p>
                        @else
                            <ul class="places-list">
                                @foreach ($recentPlaces as $room)
                                    @include('portal.saved-place', ['room' => $room, 'isSaved' => false, 'canSave' => ! $savedPlaces->contains($room)])
                                @endforeach
                            </ul>
                            <p class="mt-3 text-xs text-text-muted">Only your last {{ RecentPlaces::KEEP }} places are kept.</p>
                        @endif
                    </section>
                </div>
            </div>
        </div>
    </div>
@endsection
