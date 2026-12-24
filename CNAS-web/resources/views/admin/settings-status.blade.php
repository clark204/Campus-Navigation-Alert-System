{{-- Settings → System status (App\Services\SystemStatus): what needs fixing first, then what works. Push subscribers has
     its own row (admin/settings-subscribers), since its count is live. --}}
@php
    $live = $checks['push-subscribers'];
    [$working, $toFix] = collect($checks)->except('push-subscribers')->partition->ok;
@endphp
<header>
    <h2>System status</h2>
    <p>Checked when this page opened. Reload to check again.</p>
</header>

@foreach ($toFix as $check)
    <div class="fix">
        <h3>{{ $check->name }}<span class="sr-only">: Needs attention</span></h3>
        <p>{{ $check->summary }}</p>
        @if ($check->fix)
            <p><b>To fix it:</b> {{ $check->fix }}</p>
        @endif
    </div>
@endforeach

@unless ($live->ok)
    @include('admin.settings-subscribers')
@endunless

<h3 class="fine">{{ $toFix->isEmpty() ? "All {$working->count()} checks are fine" : "{$working->count()} are working" }}</h3>
<ul class="works">
    @foreach ($working as $check)
        <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>
            <span><b>{{ $check->name }}<span class="sr-only">: OK</span></b><small>{{ $check->summary }}</small></span>
        </li>
    @endforeach
</ul>

@if ($live->ok)
    @include('admin.settings-subscribers')
@endif

{{-- Turns emergency alerts on or off for this browser (the same control students have). --}}
@include('partials.push-alerts', ['variant' => 'row'])
