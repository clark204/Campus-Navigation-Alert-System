{{-- "Street view photos" on portal Settings → Navigation: saves every 360° photo (the web copies) in this browser's
     photo cache, so street view opens at once on a weak signal; photos added later are topped up when street view
     opens. Signed-in users only: guests get the automatic cache (photos they open, the route ahead) and no setting.
     Wired by resources/js/photo-offline.js (loaded from app.js); hidden until the script shows it. --}}
<div data-photo-offline data-map-url="{{ route('api.map') }}" hidden class="rounded-2xl border border-border bg-surface p-5">
    <div class="flex items-start gap-4">
        <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary" aria-hidden="true">
            <svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="8.5" /><ellipse cx="12" cy="12" rx="8.5" ry="3.2" /><path d="M12 15.2v4" /><path d="m10 17.6 2 1.9 2-1.9" />
            </svg>
        </span>
        <div class="min-w-0 flex-1">
            <h2 class="font-semibold">Street view photos</h2>
            <p class="mt-1 text-sm text-text-muted">Save every 360° photo on this browser, so street view opens at once, even on a weak signal. Photos you open and the ones on your route are kept anyway.</p>
        </div>
    </div>

    <p data-photo-offline-status aria-live="polite" class="mt-4 text-sm text-text-primary">Checking the photos on this browser…</p>
    <div data-photo-offline-bar role="progressbar" aria-label="Street view photos saved" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"
        class="mt-2 h-2 overflow-hidden rounded-full bg-bg-light">
        <div data-photo-offline-fill class="h-full w-0 rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"></div>
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" data-photo-offline-save hidden
            class="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-white transition hover:bg-primary-hover focus-visible:ring-4 focus-visible:ring-secondary/40 focus-visible:outline-none disabled:opacity-60">
            Save all photos
        </button>
        <button type="button" data-photo-offline-remove hidden
            class="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-primary transition hover:border-secondary hover:bg-secondary/10 focus-visible:ring-4 focus-visible:ring-secondary/40 focus-visible:outline-none">
            Remove saved photos
        </button>
    </div>
</div>
