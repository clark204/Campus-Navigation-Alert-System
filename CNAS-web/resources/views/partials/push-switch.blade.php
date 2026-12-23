{{-- The portal Home's small "Emergency alerts" switch for this device (browser push), inside the box beside the greeting. Same script and
     states as partials/push-alerts (resources/js/alerts/push.js). It is there only while alerts are off: after turning them
     on it stays, switched on, until the page is left. Turning them off again lives in Settings → Alerts.
     On iPhone (not on the Home Screen yet) and right after a block it is a link to Settings → Alerts, which has the steps.
     Hidden without JavaScript, since push needs it. Needs $settingsUrl. --}}
@php
    $pill = 'w-full items-center gap-3 py-2 pr-4 pl-2.5 text-left transition hover:bg-secondary/10 focus-visible:-outline-offset-2';
    $bell = 'grid size-10 shrink-0 place-items-center rounded-full';
@endphp
<div data-push-alerts data-push-stay data-state="off" data-push-hide-states="on denied unsupported" hidden class="group/push w-full sm:w-86">
    <button type="button" role="switch" aria-checked="false" aria-labelledby="push-switch-title" aria-describedby="push-switch-hint" data-push-turn-on
        class="{{ $pill }} hidden group-data-[state=off]/push:flex group-data-[state=on]/push:flex group-data-[state=working]/push:flex">
        <span class="{{ $bell }} bg-primary/10 text-primary transition-colors group-data-[state=on]/push:bg-primary group-data-[state=on]/push:text-white" aria-hidden="true">
            <svg class="push-bell size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2.2 2.2 0 0 0 4 0" />
            </svg>
        </span>
        <span class="min-w-0 flex-1">
            <span id="push-switch-title" class="block text-sm font-semibold">Emergency alerts</span>
            <span id="push-switch-hint" class="block text-xs text-text-muted" aria-live="polite">
                <span class="group-data-[state=on]/push:hidden">Off. Works even with the site closed</span>
                <span class="hidden group-data-[state=on]/push:inline">On for this device</span>
            </span>
        </span>
        <span class="relative h-6 w-11 shrink-0 rounded-full bg-text-muted/60 transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform group-data-[state=on]/push:bg-primary group-data-[state=on]/push:after:translate-x-5 group-data-[state=working]/push:animate-pulse group-data-[state=working]/push:after:translate-x-2.5 motion-reduce:transition-none motion-reduce:after:transition-none"
            aria-hidden="true"></span>
    </button>

    <a href="{{ $settingsUrl }}" class="{{ $pill }} hidden group-data-[state=denied]/push:flex group-data-[state=ios]/push:flex">
        <span class="{{ $bell }} bg-primary/10 text-primary" aria-hidden="true">
            <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2.2 2.2 0 0 0 4 0" />
            </svg>
        </span>
        <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold">Emergency alerts</span>
            <span class="hidden text-xs text-text-muted group-data-[state=denied]/push:block">Blocked by your browser. See how to allow them</span>
            <span class="hidden text-xs text-text-muted group-data-[state=ios]/push:block">Off. See how to turn them on for iPhone</span>
        </span>
        <svg class="size-4 shrink-0 text-text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
    </a>

    <p data-push-error role="alert" hidden class="px-4 pb-2.5 text-sm font-medium text-red-700"></p>
</div>
