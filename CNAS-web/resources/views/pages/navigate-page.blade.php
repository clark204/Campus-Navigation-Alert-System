@extends('layout.map-layout')
@use('App\Enums\AlertType')

@section('title', 'TCC NAV · Directions')

@push('scripts.map')
    @vite('resources/js/navigation/main.js')
@endpush

@section('content.map')
    {{-- "Report a problem with this photo" in the 360° viewer opens Help & contact (the portal's, or the footer form on
         the home page for guests) with the message started. Admins manage the photos themselves, so they get none. --}}
    @php($reporter = auth()->user())
    @php($reportUrl = $reporter ? ($reporter->isAdmin() ? null : route($reporter->role->portal()->value.'.help')) : route('landing').'#feedback')
    <div data-nav data-map-url="{{ route('api.map') }}" @if ($reportUrl) data-report-url="{{ $reportUrl }}" @endif class="group fixed inset-0 overflow-hidden bg-[#d5e8c3]">
        {{-- Sized with h/w-full: MapLibre's own CSS makes the container position: relative. --}}
        <div data-nav-map class="h-full w-full" role="region" aria-label="Campus map with your route"></div>

        <p class="absolute inset-0 hidden items-center justify-center p-8 text-center text-sm text-text-muted group-data-failed:flex">
            The campus map couldn't load. Check your connection and reload the page.
        </p>

        {{-- Top bar --}}
        <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-3 p-3 pt-[max(.75rem,env(safe-area-inset-top))] lg:pr-[404px]">
            <a href="{{ route('landing') }}" aria-label="Back to home"
                class="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full bg-white text-primary shadow-md transition hover:bg-bg-light">
                <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
            </a>

            <p data-insecure hidden role="status"
                class="pointer-events-auto flex-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900 shadow-md">
                <strong>This page isn't on HTTPS</strong>, so GPS, the compass and step counting are off. You can still
                preview routes and move through the directions with “Next”.
            </p>

            <div class="pointer-events-auto ml-auto flex flex-col items-end gap-2">
                {{-- While walking: "Facing up" turns the map with the person, "North up" keeps north at the top (remembered). --}}
                <button type="button" data-map-up hidden aria-pressed="true"
                    class="flex h-11 items-center gap-1.5 rounded-full bg-white pr-3.5 pl-3 text-xs font-semibold whitespace-nowrap text-primary shadow-md transition hover:bg-bg-light aria-pressed:bg-primary aria-pressed:text-white">
                    <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 20l7-4 7 4z"/></svg>
                    <span data-map-up-label>Facing up</span>
                </button>
                {{-- Where north is (the needle turns with the map); a tap goes back to north up. --}}
                <button type="button" data-north aria-label="North up" title="North up"
                    class="grid size-11 place-items-center rounded-full bg-white shadow-md transition hover:bg-bg-light">
                    <svg data-needle viewBox="0 0 24 24" class="size-7 transition-transform duration-300 ease-out motion-reduce:transition-none" aria-hidden="true">
                        <path d="M12 2.5 15.2 12H8.8z" fill="#B3121B"/>
                        <path d="M12 21.5 8.8 12h6.4z" fill="#d6d3d1"/>
                        <circle cx="12" cy="12" r="1.6" fill="#fff" stroke="#57534e" stroke-width=".8"/>
                    </svg>
                </button>
                {{-- Street view mode: walkways with 360° photos light up; tap one to look around (street-view.js). --}}
                <button type="button" data-street-view hidden aria-pressed="false"
                    aria-label="Street view" title="Street view"
                    class="grid size-11 place-items-center rounded-full bg-white text-[#1a73e8] shadow-md transition hover:bg-bg-light aria-pressed:bg-[#1a73e8] aria-pressed:text-white">
                    <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="4.5" r="2"/><path d="M11 9.5 12 7.5l2 1.5M11 9.5 8 12.5M11 9.5l4 2M11 9.5 10.5 14M10.5 14 8.5 20.5M10.5 14l3.5 6.5"/></svg>
                </button>
                <button type="button" data-recenter hidden aria-label="Follow my position again"
                    class="grid size-11 place-items-center rounded-full bg-white text-[#1a73e8] shadow-md">
                    <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>
                </button>
            </div>
        </div>

        {{-- Shown after 4 backward steps in a row, until the person walks forward again. --}}
        {{-- Which upper floor's corridors are drawn (resources/js/navigation/main.js showFloor). --}}
        <p data-floor-label hidden role="status"
            class="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 lg:left-[calc((100%-404px)/2)] rounded-full bg-white/95 px-3 py-1.5 text-sm font-semibold text-primary shadow-md"></p>
        {{-- Status pills while walking, stacked below the map buttons: wrong way / turn around, rerouting, and
             "Tap the building in front of you" while "Which way am I facing?" is on. --}}
        <div class="pointer-events-none absolute inset-x-0 top-[7.5rem] flex flex-col items-center gap-2 px-3 lg:right-[404px]">
            <p data-wrong-way hidden role="alert"
                class="flex max-w-full items-center gap-2 rounded-2xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-lg">
                <svg viewBox="0 0 24 24" class="size-5 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 20V9a4 4 0 0 0-8 0v6M4 11l4 4 4-4"/></svg>
                <span data-wrong-way-text>Wrong way, turn around</span>
            </p>
            {{-- Filled in by the script when the person leaves the route (and to confirm "I'm facing…"). --}}
            <p data-rerouting hidden role="status"
                class="max-w-full rounded-full bg-primary px-4 py-2 text-center text-sm font-semibold text-white shadow-lg"></p>
            {{-- "Which way am I facing?": the next tap on a building sets the heading toward it. --}}
            <div data-facing-hint hidden role="status"
                class="pointer-events-auto flex max-w-full items-center gap-1 rounded-full bg-primary py-1 pr-1 pl-4 text-sm font-semibold text-white shadow-lg">
                Tap the building in front of you
                <button type="button" data-facing-cancel class="min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold text-secondary transition hover:bg-white/10">Cancel</button>
            </div>
        </div>

        {{-- The end of this part of the route (destination or stairs), when it is off screen: a pin at the map's edge with
             a pointer on its rim turned toward it (main.js renderEdgeArrow). Only while navigating. It used to be a
             small arrow inside a circle, which read as a "⊘" button. --}}
        <div data-dest-arrow hidden role="img" title="Your destination is this way"
            class="pointer-events-none absolute size-11 -translate-x-1/2 -translate-y-1/2">
            <span data-dest-arrow-icon class="absolute inset-0" aria-hidden="true">
                <span class="absolute -top-2 left-1/2 -translate-x-1/2 border-x-[7px] border-b-[10px] border-x-transparent border-b-primary drop-shadow"></span>
            </span>
            <span class="absolute inset-0 grid place-items-center rounded-full bg-primary shadow-lg ring-2 ring-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" class="size-5 text-secondary" fill="currentColor"><path d="M12 22s-7-6.4-7-12a7 7 0 0 1 14 0c0 5.6-7 12-7 12z"/><circle cx="12" cy="10" r="2.5" fill="#581825"/></svg>
            </span>
        </div>

        {{-- Street view mode: what to do, and a short note when a tap finds no photo. --}}
        <p data-street-view-hint hidden role="status"
            class="pointer-events-none absolute top-[4.25rem] left-1/2 -translate-x-1/2 lg:left-[calc((100%-404px)/2)] rounded-full bg-[#1a73e8] px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm font-semibold whitespace-nowrap text-white shadow-lg">
            Tap a highlighted path to look around.
        </p>
        <p data-street-view-toast hidden role="status"
            class="pointer-events-none absolute top-[7.25rem] left-1/2 -translate-x-1/2 lg:left-[calc((100%-404px)/2)] rounded-full bg-neutral-900/85 px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm font-semibold whitespace-nowrap text-white shadow-lg">
            No photo here yet
        </p>

        {{-- Bottom sheet on phones and tablets; a card at the top right of the map from 1024 px (its top is set below an
             alert banner by the script). Below 1024 px it opens and closes (navigation/sheet.js): closed, only the
             handle and the summary line show, and the map gets the room. --}}
        <section data-sheet id="directions-sheet" aria-label="Directions"
            class="group/sheet absolute inset-x-0 bottom-0 mx-auto max-w-lg rounded-t-3xl bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,.15)] will-change-transform motion-safe:transition-transform motion-safe:duration-250 motion-safe:ease-out lg:inset-x-auto lg:top-3 lg:right-3 lg:bottom-auto lg:mx-0 lg:max-h-[calc(100dvh-1.5rem)] lg:w-[380px] lg:max-w-none lg:overflow-y-auto lg:rounded-3xl lg:pb-4 lg:shadow-xl lg:transition-none lg:will-change-auto data-collapsed:[&>[data-panel]]:opacity-0 motion-safe:[&>[data-panel]]:transition-opacity motion-safe:[&>[data-panel]]:duration-200">
            {{-- The handle: tap or drag it. Closed, the summary line under it says what the sheet holds. --}}
            <button type="button" data-sheet-toggle aria-controls="directions-sheet" aria-expanded="true" aria-label="Hide directions panel" aria-describedby="directions-sheet-summary"
                class="block w-full cursor-grab touch-none rounded-t-3xl px-4 pt-2.5 pb-1 select-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-secondary/40 focus-visible:ring-inset active:cursor-grabbing lg:hidden">
                <span class="mx-auto block h-1 w-10 rounded-full bg-border transition-colors group-data-collapsed/sheet:bg-text-muted/50" aria-hidden="true"></span>
                <span data-sheet-summary id="directions-sheet-summary"
                    class="hidden truncate pt-2 pb-1 text-center text-base font-semibold text-primary group-data-collapsed/sheet:block"></span>
            </button>

            {{-- Emergency (while an alert is active): route to the evacuation area around the danger zone. Filled by
                 resources/js/navigation/main.js from the current alert. --}}
            <div data-panel="emergency" hidden class="space-y-3 px-4 pt-3">
                <div class="flex items-start gap-3">
                    <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-alarm text-white" aria-hidden="true">
                        @foreach (AlertType::cases() as $option)
                            <svg data-emergency-icon="{{ $option->value }}" hidden class="size-6" viewBox="0 0 24 24" fill="none"
                                stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                <path d="{{ $option->icon() }}" />
                            </svg>
                        @endforeach
                    </span>
                    <div class="min-w-0">
                        <p class="flex flex-wrap items-center gap-x-2 text-sm">
                            <span data-emergency-drill hidden class="rounded bg-hazard px-1.5 text-xs font-black tracking-[.18em] text-stone-900">DRILL</span>
                            <span data-emergency-type class="font-semibold text-alarm"></span>
                            <span data-emergency-location class="text-text-muted"></span>
                        </p>
                        <h1 class="text-lg leading-snug font-semibold text-text-primary">Get to the evacuation area</h1>
                    </div>
                </div>

                <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                    <label class="block">
                        <span class="sr-only">Where are you now?</span>
                        <select data-evac-start class="login-input appearance-none truncate">
                            <option value="">Where are you now?</option>
                        </select>
                    </label>
                    <button type="button" data-evac-locate
                        class="flex items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-primary transition hover:bg-bg-light">
                        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>
                        <span>My location</span>
                    </button>
                </div>

                <p data-evac-note aria-live="polite" class="text-sm text-text-muted empty:hidden data-error:font-semibold data-error:text-alarm"></p>

                <button type="button" data-evac-go
                    class="flex w-full items-center justify-center gap-2 rounded-xl bg-alarm py-3.5 text-base font-bold text-white shadow-md transition hover:bg-alarm-deep">
                    <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
                        stroke-linejoin="round" aria-hidden="true">
                        <path d="M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 9V3m0 0h-5m5 0-6 6M7 17h6a3 3 0 0 0 3-3v-1" />
                    </svg>
                    Show route to safety
                </button>

                <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pb-1 text-xs text-text-muted">
                    <p class="flex items-center gap-3">
                        <span class="flex items-center gap-1.5"><span class="size-3 rounded-full border-2 border-alarm bg-alarm/25" aria-hidden="true"></span>Danger zone</span>
                        <span class="flex items-center gap-1.5"><span class="size-3 rounded-sm bg-safe" aria-hidden="true"></span>Evacuation area</span>
                    </p>
                    <button type="button" data-evac-plan class="py-1 font-semibold text-text-muted underline-offset-4 hover:text-primary hover:underline">
                        Directions somewhere else
                    </button>
                </div>
            </div>

            {{-- Planning --}}
            <div data-panel="plan" class="space-y-3 px-4 pt-3">
                <div class="flex items-center justify-between gap-3">
                    <h1 class="text-lg font-semibold text-primary">Where to?</h1>
                    {{-- Signed in: save the destination room (shown when the destination is a room). navigation/saved-places.js --}}
                    @auth
                        <button type="button" data-save-place hidden
                            data-saved='@json(auth()->user()->savedRooms()->pluck('code'))'
                            data-save-url="{{ route('places.save', ['room' => '__room__']) }}"
                            data-recent-url="{{ route('places.recent', ['room' => '__room__']) }}"
                            class="group/save ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-3.5 text-sm font-semibold text-primary transition hover:border-secondary hover:bg-secondary/10 focus-visible:ring-4 focus-visible:ring-secondary/40 focus-visible:outline-none data-saved:border-secondary data-saved:bg-secondary/20">
                            <svg class="size-4 fill-transparent transition group-data-saved/save:fill-current" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M6 4h12v17l-6-4-6 4z" />
                            </svg>
                            <span data-save-label>Save</span>
                        </button>
                    @endauth
                    <button type="button" data-evac-back hidden
                        class="rounded-lg bg-alarm px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-alarm-deep">
                        Back to route to safety
                    </button>
                </div>

                {{-- Settings → Directions (DirectionsBetaNote): on until the admin turns it off. --}}
                @inject('betaNote', 'App\Services\DirectionsBetaNote')
                @if ($betaNote->shown())
                    <p data-beta-note class="flex items-start gap-2 rounded-lg bg-secondary/15 px-3 py-2 text-xs leading-snug text-text-primary">
                        <span class="mt-px shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[0.65rem] font-bold tracking-wide text-primary uppercase">Beta</span>
                        <span>{{ Str::after($betaNote::TEXT, 'Beta: ') }}</span>
                    </p>
                @endif

                <div class="relative grid gap-2 pr-12">
                    <div class="relative">
                        <label class="relative block">
                            <span class="sr-only">Starting point</span>
                            <span class="absolute top-1/2 left-4 size-3 -translate-y-1/2 rounded-full border-[3px] border-primary bg-white" aria-hidden="true"></span>
                            <select data-start class="login-input appearance-none truncate pr-12 pl-10">
                                <option value="">Choose your starting point</option>
                            </select>
                        </label>
                        {{-- Scan the QR code on a room's door: it becomes the starting point (navigation/qr-scanner.js).
                             The hint shows on hover, keyboard focus, or a long press. --}}
                        <button type="button" data-qr-scan-open aria-label="Scan QR code on a room's door"
                            class="group/qr absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-primary transition select-none [-webkit-touch-callout:none] hover:bg-primary/10 focus-visible:ring-4 focus-visible:ring-secondary/40 focus-visible:outline-none">
                            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8" /></svg>
                            <span role="tooltip" aria-hidden="true"
                                class="pointer-events-none absolute right-0 bottom-full z-10 mb-2 hidden rounded-lg bg-neutral-900 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-white shadow-lg group-hover/qr:block group-focus-visible/qr:block group-data-hint/qr:block">
                                Scan QR code on a room's door
                            </span>
                        </button>
                    </div>
                    <label class="relative block">
                        <span class="sr-only">Destination</span>
                        <svg viewBox="0 0 24 24" class="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-primary" fill="currentColor" aria-hidden="true"><path d="M12 22s-7-6.4-7-12a7 7 0 0 1 14 0c0 5.6-7 12-7 12z"/></svg>
                        <select data-destination class="login-input appearance-none truncate pl-10">
                            <option value="">Choose a destination</option>
                        </select>
                    </label>
                    <button type="button" data-swap aria-label="Swap start and destination"
                        class="absolute top-1/2 right-0 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-border text-primary transition hover:bg-bg-light">
                        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M3 8l4-4 4 4M17 20V4M21 16l-4 4-4-4"/></svg>
                    </button>
                </div>

                <p data-summary class="text-sm text-text-muted" aria-live="polite">Pick where you are and where you want to go.</p>

                {{-- 360° photos on the route, in route order (filled in by the script; hidden when there are none). --}}
                <div data-route-photos hidden>
                    <p class="text-xs font-semibold text-text-muted">360° photos along the way</p>
                    <div data-route-photos-list class="-mx-1 mt-1.5 flex gap-2 overflow-x-auto px-1 pb-1"></div>
                </div>

                <details data-steps-preview hidden class="rounded-xl bg-bg-light px-4 py-2 text-sm">
                    <summary class="cursor-pointer py-1 font-semibold text-primary">Show steps</summary>
                    <ol data-steps-list class="max-h-40 list-decimal space-y-1 overflow-y-auto py-2 pl-5"></ol>
                </details>

                {{-- Guests and admins: "Voice directions" here. Students and faculty have it in Settings → Navigation. --}}
                @if (! auth()->user() || auth()->user()->isAdmin())
                    @include('partials.voice-directions', ['variant' => 'compact'])
                @endif

                <button type="button" data-start-nav disabled
                    class="w-full rounded-xl bg-primary py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40">
                    Start
                </button>
            </div>

            {{-- Navigating --}}
            <div data-panel="nav" hidden class="px-4 pt-3">
                <div class="rounded-2xl bg-primary p-4 text-white">
                    <div class="flex items-center gap-4" aria-live="polite">
                        <span data-icon class="grid size-14 shrink-0 place-items-center rounded-xl bg-white/15" aria-hidden="true"></span>
                        <div class="min-w-0">
                            <p data-next-distance class="text-2xl leading-tight font-semibold"></p>
                            <p data-instruction class="text-sm leading-snug text-white/90"></p>
                        </div>
                    </div>
                    {{-- A 360° photo of the spot just ahead on the route (shown from 30 m before it). --}}
                    <button type="button" data-see-spot hidden
                        class="mt-3 flex w-full items-center gap-3 rounded-xl bg-white/15 p-1.5 pr-3 text-left transition hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white">
                        <img data-see-spot-thumb alt="" class="h-10 w-20 shrink-0 rounded-lg bg-white/10 object-cover">
                        <span class="min-w-0 flex-1">
                            <span class="block text-sm font-semibold">See this spot</span>
                            <span data-see-spot-name class="block truncate text-xs text-white/75"></span>
                        </span>
                        <svg viewBox="0 0 24 24" class="size-5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>
                    </button>
                </div>
                <p data-then class="mt-2 min-h-4 truncate text-xs text-text-muted"></p>

                {{-- What is in front of the person and where the destination is, or how to say which way they face. --}}
                <div data-facing-row hidden class="mt-2 space-y-1.5" aria-live="polite">
                    <p data-ahead hidden class="flex w-fit max-w-full items-center gap-1.5 rounded-full bg-secondary/20 py-1 pr-3 pl-2 text-sm text-primary">
                        <svg viewBox="0 0 24 24" class="size-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
                        <span class="truncate">In front of you: <strong data-ahead-name class="font-semibold"></strong></span>
                    </p>
                    <div class="flex items-center gap-2">
                        <div class="min-w-0 flex-1">
                            <p data-heading-hint hidden class="text-xs leading-snug text-text-muted">Walk a few steps or tap the building in front of you</p>
                            <p data-dest-side class="text-xs font-medium text-text-primary empty:hidden"></p>
                        </div>
                        <button type="button" data-facing-pick aria-pressed="false"
                            class="shrink-0 rounded-full border border-primary/25 px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/5 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-white">
                            Which way am I facing?
                        </button>
                    </div>
                </div>

                <div data-stairs hidden class="mt-3">
                    <button type="button" data-confirm-floor
                        class="w-full rounded-xl bg-secondary py-4 text-base font-bold text-primary-hover shadow-md transition hover:bg-secondary-hover hover:text-white"></button>
                    <p class="mt-1.5 text-center text-xs text-text-muted">Tap when you've reached the floor. Steps on the stairs aren't counted.</p>
                </div>

                <div class="mt-3 flex items-baseline justify-between gap-3 text-sm">
                    <p class="shrink-0 whitespace-nowrap"><strong data-remaining class="text-text-primary"></strong> <span class="text-text-muted">· <span data-eta></span></span></p>
                    {{-- Where the current part of the route leads ("to the stairs near … · then …"); may wrap. --}}
                    <p data-dest class="min-w-0 text-right leading-snug break-words text-text-muted"></p>
                </div>

                <div class="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
                    <button type="button" data-im-here
                        class="rounded-xl border border-primary/25 bg-primary/5 py-3 text-sm font-semibold text-primary transition hover:bg-primary/10">
                        I'm here
                    </button>
                    <button type="button" data-next-step hidden
                        class="rounded-xl bg-primary py-3 text-sm font-semibold text-white shadow-md transition hover:bg-primary-hover">
                        Next
                    </button>
                    <button type="button" data-mute aria-pressed="false" aria-label="Mute voice"
                        class="grid size-12 place-items-center rounded-xl border border-border text-primary transition hover:bg-bg-light">
                        <svg data-icon-on viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>
                        <svg data-icon-off viewBox="0 0 24 24" class="hidden size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>
                    </button>
                    <button type="button" data-end class="rounded-xl bg-red-600 px-5 text-sm font-semibold text-white transition hover:bg-red-700">
                        End
                    </button>
                </div>
                {{-- Filled in by the script with why manual mode is on. --}}
                <p data-sensor-note hidden role="status"
                    class="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"></p>
            </div>

            {{-- Arrived --}}
            <div data-panel="arrived" hidden class="px-4 pt-4 text-center">
                <span class="mx-auto grid size-14 place-items-center rounded-full bg-secondary/20 text-primary" aria-hidden="true">
                    <svg viewBox="0 0 24 24" class="size-7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>
                </span>
                <h2 data-arrived-text class="mt-3 text-lg font-semibold text-primary" role="status"></h2>
                <button type="button" data-done
                    class="mt-4 w-full rounded-xl bg-primary py-3.5 text-sm font-bold text-white transition hover:bg-primary-hover">
                    Done
                </button>
            </div>
        </section>

        @if (request()->boolean('debug'))
            {{-- Admins also get every photo point, hidden ones too, to see why a photo is not on the route. --}}
            <details data-debug open aria-label="Debug panel"
                @if (auth()->user()?->isAdmin()) data-dbg-panoramas="{{ route('admin.panoramas.route-debug') }}" @endif
                class="absolute top-16 left-3 max-h-[40dvh] w-60 space-y-1 overflow-y-auto rounded-xl bg-black/75 px-3 py-2 font-mono text-[11px] leading-4 text-white">
                <summary class="cursor-pointer font-semibold">debug <span data-sim-flag hidden class="ml-1 rounded bg-amber-400 px-1 text-black">SIMULATED</span></summary>
                <p class="break-all">build: <span data-dbg="build"></span></p>
                <p class="break-words">gps: <span data-dbg="gps"></span></p>
                <p>speed: <span data-dbg="speed"></span></p>
                <p>heading: <span data-dbg="heading"></span></p>
                <p class="break-words">compass: <span data-dbg="compass"></span></p>
                <p class="break-words">in front: <span data-dbg="ahead"></span></p>
                {{-- Check the walk with and without a compass: force one heading source, or fake a compass. --}}
                <label class="flex items-center justify-between gap-2">heading from
                    <select data-dbg-heading-force class="w-28 rounded bg-white/15 px-1 py-0.5 text-white [&>option]:text-black"></select>
                </label>
                <label class="flex items-center gap-2"><input data-dbg-fake-compass type="checkbox"> fake compass (route way)</label>
                <p>steps: <span data-dbg="steps"></span></p>
                <p>motion events: <span data-dbg="motion"></span></p>
                <p>last peak: <span data-dbg="peak"></span></p>
                <p>position from: <span data-dbg="source"></span></p>
                <p class="break-words">off route: <span data-dbg="off-route"></span></p>
                <p>progress: <span data-dbg="progress"></span></p>
                <p>mode: <span data-dbg="mode"></span></p>
                <p class="break-words">sensors: <span data-dbg="sensors"></span></p>
                <p>graph: <span data-dbg="graph"></span></p>
                {{-- 360° photos on the current route (resources/js/route-panoramas.js), one per line. --}}
                <div class="break-words">photos: <span data-dbg="panoramas" class="whitespace-pre-line"></span></div>
                <label class="flex items-center justify-between gap-2 pt-1">stride (m)
                    <input data-dbg-stride type="number" step="0.01" min="0.3" max="1.4" class="w-16 rounded bg-white/15 px-1 py-0.5">
                </label>
                <label class="flex items-center justify-between gap-2">step threshold
                    <input data-dbg-threshold type="number" step="0.1" min="0.2" class="w-16 rounded bg-white/15 px-1 py-0.5">
                </label>
                <label class="flex items-center gap-2"><input data-dbg-graph type="checkbox" checked> show graph</label>
                <button type="button" data-dbg-step class="mt-1 w-full rounded bg-white/20 py-1 hover:bg-white/30">+1 step</button>
                {{-- Fake GPS for testing away from campus (resources/js/navigation/simulate.js). --}}
                <div class="mt-2 space-y-1 border-t border-white/20 pt-2">
                    <label class="flex items-center gap-2 font-semibold"><input data-sim-toggle type="checkbox"> Simulate GPS</label>
                    <p data-sim-badge hidden class="rounded bg-amber-400 py-0.5 text-center font-bold tracking-widest text-black">SIMULATED</p>
                    <div class="grid grid-cols-2 gap-1">
                        <button type="button" data-sim-walk disabled class="rounded bg-white/20 py-1 hover:bg-white/30 disabled:opacity-40">Walk route</button>
                        <button type="button" data-sim-walk-off disabled aria-pressed="false"
                            class="rounded bg-white/20 py-1 hover:bg-white/30 disabled:opacity-40 aria-pressed:bg-amber-400 aria-pressed:text-black">Walk off route</button>
                    </div>
                    <p data-sim-status class="text-white/80"></p>
                </div>
            </details>
        @endif

        {{-- "Scan QR code": the back camera with a viewfinder; a room's door code fills in the starting point. --}}
        <dialog data-qr-scan aria-labelledby="qr-scan-title" class="qr-scan text-white">
            <div class="relative flex h-full flex-col">
                <div class="flex items-center justify-between gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
                    <h2 id="qr-scan-title" class="text-base font-semibold">Scan the QR code on a door</h2>
                    <button type="button" data-qr-scan-close class="min-h-11 rounded-xl bg-white/15 px-4 text-sm font-semibold transition hover:bg-white/25">Cancel</button>
                </div>
                <div class="relative min-h-0 flex-1 overflow-hidden">
                    <video data-qr-video playsinline muted autoplay class="absolute inset-0 h-full w-full object-cover"></video>
                    <div class="pointer-events-none absolute inset-0 grid place-items-center p-8" aria-hidden="true">
                        <div class="app-download-viewfinder qr-scan-frame relative aspect-square w-[min(72vw,18rem)] rounded-3xl [--corner:2.25rem]">
                            <span data-qr-line class="qr-scan-line"></span>
                        </div>
                    </div>
                </div>
                <div class="px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center">
                    <p data-qr-status aria-live="polite" class="text-sm text-white/85">Point your camera at the code. It reads by itself.</p>
                    <p data-qr-error hidden role="alert" class="mt-2 rounded-xl bg-white/10 px-4 py-3 text-sm font-medium text-[#ffd6d6]"></p>
                </div>
            </div>
        </dialog>
    </div>
@endsection
