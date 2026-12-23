{{-- The campus with a pin for each place of the list beside it, and the walk to the one that is shown (js/places-map.js,
     css/places.css). For a .places with data-places around it and the list (Saved places, and the staff's Home). --}}
<section class="places-map" aria-label="The place on the campus map" data-places-map>
    <div class="places-campus" data-places-campus aria-hidden="true">
        <svg class="walk-map"></svg>
    </div>
    <div class="places-about">
        <div class="min-w-0">
            <p class="font-semibold wrap-anywhere" data-places-name></p>
            <p class="text-sm text-white/75 tabular-nums" data-places-walk></p>
        </div>
        <a class="class-go shrink-0 px-4 text-sm" data-places-go>Directions</a>
    </div>
</section>
