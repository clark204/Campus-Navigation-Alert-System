{{-- "Hear it" in the Voice directions card (portal Settings → Navigation): speaks one direction while a student walks to the
     turn (js/settings-live.js). It doesn't change the setting. Hidden where the browser can't speak. --}}
<div data-voice-sample hidden class="basis-full">
    <div class="voice-sample @container">
        <span class="voice-sample-road" aria-hidden="true"></span>
        <span class="voice-sample-turn" aria-hidden="true">
            <svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 20v-7a4 4 0 0 1 4-4h7m-4-4 4 4-4 4" /></svg>
        </span>
        <span class="voice-sample-student" data-voice-sample-student aria-hidden="true">@include('partials.walking-student')</span>
        <p class="voice-sample-says">
            <span class="voice-bars" aria-hidden="true"><span></span><span></span><span></span><span></span></span>
            <span data-voice-sample-words>In 30 meters, turn right near the Library</span>
        </p>
    </div>
    <button type="button" data-voice-sample-play
        class="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface pr-4 pl-3 text-sm font-semibold text-primary transition hover:border-secondary hover:bg-secondary/10">
        <svg class="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a.8.8 0 0 0 1.2.7l10.3-6.5a.8.8 0 0 0 0-1.4L9.2 4.8A.8.8 0 0 0 8 5.5z" /></svg>
        Hear a sample
    </button>
</div>
