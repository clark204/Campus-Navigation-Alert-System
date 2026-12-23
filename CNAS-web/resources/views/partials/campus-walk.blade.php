{{-- Moving background: a student walks on the campus map, stops halfway, reads "Continue walking" and goes on
     (resources/js/campus-walk, look in resources/css/campus-walk.css). Put it first in a `relative isolate` section, and
     mark the words beside the card with data-walk-words and the card with data-walk-card, so the map stays clear of them. --}}
<div class="campus-walk" data-campus-walk data-map-url="{{ route('api.map') }}">
    <div class="walk-world" data-walk-world aria-hidden="true">
        <svg class="walk-map" data-walk-map></svg>
        <div class="walk-pin" data-walk-pin>
            <svg viewBox="0 0 28 36"><path d="M14 36C10 28 1 23 1 14a13 13 0 0 1 26 0c0 9-9 14-13 22Z" fill="#F0B429" /><circle cx="14" cy="14" r="5" fill="#581825" /></svg>
        </div>
        <div class="walk-student" data-walk-student>
            @include('partials.walking-student')
        </div>
        <div class="walk-message" data-walk-message></div>
    </div>

    <label class="absolute bottom-0 left-2 grid size-11 cursor-pointer place-items-center rounded-full text-white/70 hover:text-white has-focus-visible:outline-2 has-focus-visible:outline-secondary motion-reduce:hidden sm:bottom-3 sm:left-3">
        <input type="checkbox" data-walk-pause class="peer sr-only" aria-label="Pause the moving background">
        <svg class="size-5 peer-checked:hidden" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 4h3v12H6zM11 4h3v12h-3z" /></svg>
        <svg class="hidden size-5 peer-checked:block" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 4l10 6-10 6z" /></svg>
    </label>
</div>
