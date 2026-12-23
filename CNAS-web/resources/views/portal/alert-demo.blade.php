{{-- A small phone that shows what an alert of $level does (portal Settings → Alerts): a banner; a banner and a popup with a
     chime; the whole screen with "I'm safe". Drawn and played by css/settings.css after $at seconds. Decorative: the words
     beside it say the same. --}}
@use('App\Enums\AlertSeverity')
<span class="alert-demo" data-demo="{{ $level->value }}" style="--at: {{ $at }}s" aria-hidden="true">
    <span class="alert-demo-ring"></span>
    <span class="alert-demo-phone">
        <span class="alert-demo-app"></span>
        @if ($level->isEmergency())
            <span class="alert-demo-alarm">
                <span class="alert-demo-mark">!</span>
                <span class="alert-demo-safe">I'm safe</span>
            </span>
            <span class="alert-demo-tap"></span>
        @else
            <span class="alert-demo-banner">!</span>
            @if ($level === AlertSeverity::Warning)
                <span class="alert-demo-popup">!</span>
            @endif
        @endif
    </span>
</span>
