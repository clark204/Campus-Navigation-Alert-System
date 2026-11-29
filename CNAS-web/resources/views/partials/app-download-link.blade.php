{{-- The always-available "Get the TCC NAV app" link (site footer and landing page). Hidden while the admin's switch is
     off, the link is empty, or on iPhone/iPad. On Android it downloads the APK and app-download.js shows the install
     steps; on desktop it opens the QR code modal (without JavaScript it is a plain download link). $class: its look. --}}
@if ($appDownload && $appDownload['platform'] !== 'ios')
    <a href="{{ $appDownload['url'] }}" data-app-download-open @if ($appDownload['platform'] === 'android') download @endif
        @class(['inline-flex items-center gap-1.5', $class ?? ''])>
        <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
        Get the TCC NAV app
    </a>
@endif
