{{-- "Get the TCC NAV app" (docs/settings.md "Mobile app"), in the index, portal and map layouts. $appDownload comes from the
     view composer in AppServiceProvider: null while the admin's switch is off or the link is empty, so nothing renders.
     The server picks the version from the user agent: a bottom sheet on Android phones, a QR code modal on desktop,
     nothing on iPhone/iPad. resources/js/app-download.js opens it about 3 s after load when $autoPrompt (landing page,
     /navigate, portal), never in the installed web app or during an active alert, and remembers "Not now" (14 days),
     Download and Done (for good) in localStorage. The footer and landing links ([data-app-download-open]) open it too. --}}
@if ($appDownload && $appDownload['platform'] !== 'ios')
    @php
        $autoPrompt ??= false;
        $android = $appDownload['platform'] === 'android';
        $version = filled($appDownload['version']) ? 'Version '.$appDownload['version'] : null;
        $secondaryButton = 'min-h-11 rounded-xl px-4 text-sm font-semibold text-text-muted transition hover:bg-bg-light hover:text-primary';
        $primaryButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white shadow-[inset_0_-3px_0_var(--color-secondary)] transition hover:bg-primary-hover';
    @endphp
    <dialog data-app-download data-platform="{{ $appDownload['platform'] }}" @if ($autoPrompt) data-auto @endif
        aria-labelledby="app-download-title" aria-describedby="app-download-why"
        @class(['app-download text-text-primary', 'app-download--sheet' => $android, 'app-download--modal' => ! $android])>
        @if ($android)
            {{-- Android: a small bottom sheet. After Download it shows the install steps. --}}
            <div class="px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <span class="mx-auto mb-4 block h-1 w-10 rounded-full bg-border" aria-hidden="true"></span>
                <div class="flex items-center gap-3.5">
                    <span class="grid size-14 shrink-0 place-items-center rounded-2xl bg-secondary/15 ring-1 ring-secondary/40" aria-hidden="true">
                        <img src="{{ asset('logo/nav-logo.svg') }}" alt="" class="size-12">
                    </span>
                    <div class="min-w-0">
                        <h2 id="app-download-title" class="text-lg font-semibold tracking-tight text-primary">Get the TCC NAV app</h2>
                        <p class="text-xs text-text-muted">For Android @if ($version)<span class="tabular-nums">({{ $version }})</span>@endif</p>
                    </div>
                </div>
                <p id="app-download-why" class="mt-3 text-sm text-text-muted">Faster directions and emergency alerts even when your phone is locked.</p>

                <div data-app-download-offer class="mt-5 grid grid-cols-[auto_1fr] gap-2">
                    <button type="button" data-app-download-later class="{{ $secondaryButton }}">Not now</button>
                    <a href="{{ $appDownload['url'] }}" download data-app-download-get class="{{ $primaryButton }}">
                        <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" /></svg>
                        Download APK
                    </a>
                </div>

                <div data-app-download-steps hidden class="mt-5">
                    <h3 tabindex="-1" data-app-download-steps-heading class="mb-3 text-sm font-semibold focus:outline-none">Downloading. Then install it in 3 steps:</h3>
                    @include('partials.app-install-steps')
                    <button type="button" data-app-download-done class="{{ $primaryButton }} mt-5 w-full">Done</button>
                </div>
            </div>
        @else
            {{-- Desktop: a QR code to scan with an Android phone. --}}
            <div class="grid gap-6 p-6 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-7 sm:p-7">
                <figure class="mx-auto w-52 sm:mx-0">
                    {{-- The viewfinder: gold corners around the code, like a phone camera's scan frame. --}}
                    <div class="app-download-viewfinder relative rounded-2xl bg-white p-4">
                        <div class="app-download-qr text-primary-hover" role="img" aria-label="QR code of the TCC NAV app download link">{!! $appDownload['qr'] !!}</div>
                    </div>
                    <figcaption class="mt-3 text-center text-xs font-medium text-text-muted">Scan with your Android phone's camera</figcaption>
                </figure>

                <div class="min-w-0">
                    <div class="flex items-center gap-3">
                        <img src="{{ asset('logo/nav-logo.svg') }}" alt="" class="size-11 shrink-0">
                        <h2 id="app-download-title" class="text-lg leading-snug font-semibold tracking-tight text-primary">Get the TCC NAV app on your Android phone</h2>
                    </div>
                    <p id="app-download-why" class="mt-2 text-sm text-text-muted">Faster directions and emergency alerts even when your phone is locked.</p>
                    @if ($version)
                        <p class="mt-2 text-xs text-text-muted tabular-nums">{{ $version }}</p>
                    @endif

                    <div class="mt-4 border-t border-border pt-4">
                        <h3 class="mb-2 text-xs font-semibold">After it downloads on your phone</h3>
                        @include('partials.app-install-steps', ['small' => true])
                    </div>

                    @include('partials.app-download-copy', ['url' => $appDownload['url'], 'class' => 'mt-4'])
                </div>
            </div>
            <div class="flex justify-end gap-2 border-t border-border bg-bg-light/60 px-6 py-4">
                <button type="button" data-app-download-later class="{{ $secondaryButton }}">Not now</button>
                <button type="button" data-app-download-done class="{{ $primaryButton }}">Done</button>
            </div>
        @endif
    </dialog>
    @vite('resources/js/app-download.js')
@endif
