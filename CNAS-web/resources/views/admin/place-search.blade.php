{{-- Search above the list of Buildings and Rooms, over the rows in the page. Needs $count and $what ("place" or "room"). --}}
@use('Illuminate\Support\Str')
<search class="bldg-search">
    <label for="place-search" class="sr-only">Search {{ Str::plural($what) }}</label>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 2-4-4" /></svg>
    <input id="place-search" type="search" data-search-places aria-controls="places" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"
        placeholder="Search {{ $count }} {{ Str::plural($what, $count) }}">
    <p class="sr-only" role="status" data-found></p>
    <p class="sr-only" role="status" data-pressed></p>
</search>
