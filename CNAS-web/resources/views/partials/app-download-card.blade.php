{{-- "Get the TCC NAV app" card in Settings (portal Settings → Get the app; admin Settings → Mobile app, above the link
     setting). Renders nothing while the switch is off or the link is empty ($appDownload null, AppServiceProvider).
     Android: Download APK. Desktop: the QR code with Copy link. iPhone/iPad: the app is Android only for now.
     $appDevice: the phone this user last used the app on (a push token linked to their account), or null. --}}
@if ($appDownload)
    @php
        $platform = $appDownload['platform'];
        $version = filled($appDownload['version']) ? 'Version '.$appDownload['version'] : null;
    @endphp
    <section aria-labelledby="app-card-title" class="overflow-hidden rounded-2xl border border-border bg-surface">
        <div class="flex items-center gap-4 bg-primary px-5 py-4 text-white shadow-[inset_0_-3px_0_var(--color-secondary)]">
            <span class="grid size-14 shrink-0 place-items-center rounded-2xl bg-white" aria-hidden="true">
                <img src="{{ asset('logo/nav-logo.svg') }}" alt="" class="size-12">
            </span>
            <div class="min-w-0">
                <h2 id="app-card-title" class="text-lg font-semibold">Get the TCC NAV app</h2>
                <p class="text-sm text-white/75">For Android @if ($version)<span class="tabular-nums">({{ $version }})</span>@endif</p>
            </div>
        </div>

        <div class="grid gap-5 p-5">
            <p class="text-sm text-text-muted">Directions and emergency alerts even when your phone is locked.</p>

            @if ($appDevice)
                <p class="flex items-start gap-2.5 rounded-xl bg-safe-tint px-4 py-3 text-sm text-text-primary">
                    <svg class="mt-0.5 size-4 shrink-0 text-safe" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                    <span>You're using the app on <strong class="font-semibold">{{ $appDevice->device_name ?: 'your phone' }}</strong>. You can still get it for another phone below.</span>
                </p>
            @endif

            @if ($platform === 'ios')
                <p class="rounded-xl bg-bg-light px-4 py-3 text-sm text-text-primary">The app is for Android for now. You can keep using TCC NAV in your browser.</p>
            @else
                <div @class(['grid gap-5', 'sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-start' => $platform === 'desktop'])>
                    @if ($platform === 'desktop')
                        <figure class="mx-auto w-44 sm:mx-0">
                            <div class="app-download-viewfinder relative rounded-2xl bg-white p-3 ring-1 ring-border">
                                <div class="app-download-qr text-primary-hover" role="img" aria-label="QR code of the TCC NAV app download link">{!! $appDownload['qr'] !!}</div>
                            </div>
                            <figcaption class="mt-2 text-center text-xs font-medium text-text-muted">Scan with your Android phone</figcaption>
                        </figure>
                    @endif

                    <div class="min-w-0">
                        <h3 class="mb-3 text-sm font-semibold">Install it in 3 steps</h3>
                        @include('partials.app-install-steps')

                        @if ($platform === 'android')
                            <a href="{{ $appDownload['url'] }}" download
                                class="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white shadow-[inset_0_-3px_0_var(--color-secondary)] transition hover:bg-primary-hover">
                                <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" /></svg>
                                Download APK
                            </a>
                        @else
                            @include('partials.app-download-copy', ['url' => $appDownload['url'], 'class' => 'mt-5'])
                        @endif
                    </div>
                </div>
            @endif
        </div>
    </section>
    @vite('resources/js/app-download.js')
@endif
