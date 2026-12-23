{{-- Admin > Emergency alerts while nothing is active: the green light with when the last alert was, then the kinds of
     emergency, each a link to the send form with its wording. The phone beside them shows what everyone would get for
     the one pointed at (resources/js/alert-kinds.js); on phones and tablets the send form has it instead.
     Look: resources/css/alerts-page.css. Needs $lastSent (['real' => ?Carbon, 'drill' => ?Carbon]). --}}
@use('App\Enums\AlertType')
@php
    $kinds = collect(AlertType::cases())->sortByDesc(fn (AlertType $type) => $type->defaultSeverity()->isEmergency())->values();
    $first = $kinds->first();
@endphp
<section aria-labelledby="ready-heading" class="alert-ready" data-alert-kinds>
    <div class="min-w-0 p-5 sm:p-8">
        <div class="flex items-center gap-4 border-b border-border pb-6">
            <span class="alert-quiet" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5.5 12.5 4.2 4.2L18.5 8" pathLength="1" /></svg>
            </span>
            <div class="min-w-0">
                <h2 id="ready-heading" class="text-lg font-semibold">No alert is active</h2>
                <p class="text-sm text-text-muted">
                    @if ($lastSent['real'] || $lastSent['drill'])
                        {{ $lastSent['real'] ? 'The last alert was '.$lastSent['real']->diffForHumans().'.' : 'No real alert has been sent yet.' }}
                        {{ $lastSent['drill'] ? 'The last drill was '.$lastSent['drill']->diffForHumans().'.' : 'No drill has been held yet.' }}
                    @else
                        None has been sent yet.
                    @endif
                </p>
            </div>
        </div>

        <h3 class="mt-6 text-lg font-semibold">Is something happening?</h3>
        <p class="mt-0.5 text-sm text-text-muted">Choose what it is. The wording is ready, and nothing is sent until you confirm.</p>
        <ul class="alert-choices">
            @foreach ($kinds as $type)
                @php($level = $type->defaultSeverity())
                <li>
                    <a href="{{ route('admin.alerts.create', ['type' => $type->value]) }}" style="--level: {{ $level->color() }}"
                        data-kind="{{ $type->value }}" data-severity="{{ $level->value }}" data-label="{{ $type->label() }}"
                        data-title="{{ $type->template()['title'] }}" data-what-to-do="{{ $type->template()['what_to_do'] }}" @if ($type === $first) data-shown @endif>
                        <span class="alert-log-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{ $type->icon() }}" /></svg></span>
                        <span class="min-w-0">
                            <span class="block font-semibold">{{ $type->label() }}</span>
                            <span class="block text-sm text-text-muted">{{ $level->arrivesAs() }}</span>
                        </span>
                        <span class="alert-choice-go" aria-hidden="true">Write alert</span>
                    </a>
                </li>
            @endforeach
        </ul>
    </div>
    <div class="alert-phone">
        @include('admin.alert-phone-preview', [
            'type' => $first, 'severity' => $first->defaultSeverity(), 'drill' => false, 'location' => 'Whole campus',
            'title' => $first->template()['title'], 'whatToDo' => $first->template()['what_to_do'],
        ])
    </div>
</section>
