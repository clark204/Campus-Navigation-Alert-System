{{-- Settings → System status, Push subscribers ($live, a StatusCheck): js/push-subscribers-live.js asks the server for the
     count while the tab is open and switches the badge. --}}
<div class="set" data-push-subscribers-live data-url="{{ route('admin.settings.push-subscribers') }}">
    <span>
        <b>{{ $live->name }}</b>
        <span class="set-badge">
            @include('admin.status-badge', ['ok' => true, 'hidden' => ! $live->ok])
            @include('admin.status-badge', ['ok' => false, 'hidden' => $live->ok])
        </span>
        <small data-check-summary aria-live="polite">{{ $live->summary }}</small>
        <small data-check-fix @if ($live->ok || ! $live->fix) hidden @endif class="text-text-primary">{{ $live->fix }}</small>
        <small data-live-state class="empty:hidden data-[tone=error]:text-red-700 data-[tone=warning]:text-amber-800"></small>
    </span>
</div>
