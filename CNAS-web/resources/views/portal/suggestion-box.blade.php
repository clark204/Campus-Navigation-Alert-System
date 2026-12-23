{{-- The suggestion box beside the form of Help & contact: the note above it shows the topic and the first words of the
     message, and goes into the slot when it is sent (js/help.js sets data-state, css/help.css moves it). Decorative: the
     form and its status line say the same. $topics and $icon come from portal/help-page. --}}
<div class="help-box" data-help-box data-state="blank" aria-hidden="true">
    <div class="help-box-air">
        <div class="help-note" data-help-note>
            <p class="help-note-topic">
                <svg viewBox="0 0 24 24" {!! $icon !!}><path data-note-icon d="{{ $topics['other'][0] }}" /></svg>
                <span data-note-topic>Your message</span>
            </p>
            <p class="help-note-words" data-note-words></p>
        </div>
    </div>
    <div class="help-box-body">
        <div class="help-box-lid"><span class="help-box-slot"></span></div>
        <div class="help-box-front">
            <div class="help-plate">
                <p class="help-plate-side"><img src="{{ asset('logo/nav-logo.svg') }}" alt=""> For the administrator</p>
                <p class="help-plate-side help-plate-back">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" pathLength="1" /></svg>
                    Sent
                </p>
            </div>
            <span class="help-box-lock"></span>
        </div>
    </div>
</div>
