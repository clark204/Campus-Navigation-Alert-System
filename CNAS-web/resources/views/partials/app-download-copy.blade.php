{{-- "Copy link" for the app download link (the QR code modal and the desktop Settings card; app-download.js). If the
     clipboard is blocked, the link shows in a box, selected, to copy by hand. $url, $class: spacing. --}}
<div data-app-download-copy @class([$class ?? ''])>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" data-copy-button
            class="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 text-sm font-semibold text-primary transition hover:border-secondary hover:bg-secondary/10">
            <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 9h10v10H9zM5 15V5h10" /></svg>
            Copy link
        </button>
        <p data-copy-status aria-live="polite" class="text-xs font-medium text-safe"></p>
    </div>
    <label data-copy-fallback hidden class="mt-2 block">
        <span class="sr-only">Download link</span>
        <input type="text" readonly value="{{ $url }}" class="login-input text-xs">
    </label>
</div>
