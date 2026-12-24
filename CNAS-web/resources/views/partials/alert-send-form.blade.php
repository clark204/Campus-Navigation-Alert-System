{{-- The "Send emergency alert" form, shared by Admin > Emergency alerts and the trusted users' portal page: what is
     happening, how serious it is, where, and the words, with the phone beside them showing what everyone will get. On
     phones "Send alert" stays at the bottom of the screen. resources/js/alert-picker.js runs the map and the wording;
     without JavaScript the kind, the buildings and the words still work. Look: resources/css/alert-write.css.
     Needs $action (POST URL), and from the controller $types, $type, $severities, $severity,
     $buildings, $radii, $defaultRadius. --}}
@use('App\Enums\AlertType')

@php
    $templates = collect($types)->mapWithKeys(fn (AlertType $option) => [$option->value => $option->template()]);
    $wording = fn (string $field) => old($field, $type->template()[$field]);
    $checkedBuildings = old('building_codes', []);
    $radius = (int) old('danger_radius_m', $defaultRadius);
@endphp

<form method="POST" action="{{ $action }}" novalidate data-submit-once data-alert-picker
    data-map-url="{{ route('api.map') }}"
    data-templates="{{ $templates->toJson() }}"
    data-campus-wide="{{ collect($types)->filter->isCampusWide()->map->value->values()->toJson() }}"
    data-confirm="Send this alert to everyone now?"
    class="alert-write pb-24 lg:pb-0">
    @csrf
    <input type="hidden" name="latitude" value="{{ old('latitude') }}" data-picker-latitude>
    <input type="hidden" name="longitude" value="{{ old('longitude') }}" data-picker-longitude>

    @include('portal.page-title', ['title' => 'Send emergency alert', 'lead' => 'Everyone sees it within 15 seconds, and subscribed devices get a notification.'])

    @if ($errors->any())
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <p class="font-semibold">The alert wasn't sent.</p>
            <ul class="mt-1 list-disc pl-5">
                @foreach ($errors->all() as $message)
                    <li>{{ $message }}</li>
                @endforeach
            </ul>
        </div>
    @endif

    <div class="alert-write-layout">
        <div class="alert-sheet">
            <fieldset>
                <legend>What is happening?</legend>
                <div class="alert-kind-row">
                    @foreach ($types as $option)
                        <label>
                            <input type="radio" name="type" value="{{ $option->value }}" @checked($type === $option) data-default-severity="{{ $option->defaultSeverity()->value }}" data-type-label="{{ $option->label() }}" class="sr-only">
                            <span class="alert-log-icon" style="--level: {{ $option->defaultSeverity()->color() }}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{ $option->icon() }}" /></svg></span>
                            <span>{{ $option->label() }}</span>
                        </label>
                    @endforeach
                </div>
            </fieldset>

            {{-- The kind's own level is preselected (alert-picker.js); the sender can change it. --}}
            @include('admin.severity-cards', ['selected' => $severity])

            <section aria-labelledby="where-heading">
                <h2 id="where-heading">Where is it?</h2>
                <p class="alert-hint" data-picker-hint>It goes to the whole campus.</p>

                <div class="alert-pick">
                    <div class="alert-pick-map" data-picker-map role="region" aria-label="Campus map: tap where the emergency is to put the pin there. The buildings are also in the list below."></div>
                    <p class="alert-pick-failed">The map couldn't load. Choose the affected buildings below, or send it to the whole campus.</p>
                </div>

                <div class="alert-where">
                    <p>
                        <span class="font-semibold" data-picker-location aria-live="polite">Whole campus</span>
                        <button type="button" data-picker-clear hidden>Remove pin</button>
                    </p>
                    <fieldset data-picker-radius class="alert-radius" @if (! old('latitude')) disabled @endif>
                        <legend class="sr-only">Danger zone</legend>
                        <span aria-hidden="true">Danger zone</span>
                        <div>
                            @foreach ($radii as $option)
                                <label>
                                    <input type="radio" name="danger_radius_m" value="{{ $option }}" @checked($radius === $option) class="sr-only">
                                    <span>{{ $option }} m</span>
                                </label>
                            @endforeach
                        </div>
                    </fieldset>
                </div>

                <details data-picker-buildings @if ($checkedBuildings || $errors->has('building_codes.*')) open @endif class="alert-more">
                    <summary>Choose buildings from a list <span data-picker-building-count>{{ count($checkedBuildings) ? '('.count($checkedBuildings).')' : '' }}</span></summary>
                    <div class="alert-buildings">
                        @foreach ($buildings as $code => $name)
                            <label>
                                <input type="checkbox" name="building_codes[]" value="{{ $code }}" @checked(in_array($code, $checkedBuildings, true)) data-building-name="{{ $name }}">
                                {{ $name }}
                            </label>
                        @endforeach
                    </div>
                </details>
            </section>

            @include('admin.alert-wording-fields', ['value' => $wording])
        </div>

        <div class="alert-out">
            <div class="alert-out-phone">
                @include('admin.alert-phone-preview', [
                    'type' => $type, 'severity' => $severity ?? $type->defaultSeverity(), 'drill' => (bool) old('is_drill'), 'location' => 'Whole campus',
                    'title' => $wording('title'), 'whatToDo' => $wording('what_to_do'), 'caption' => 'What everyone will get',
                ])
            </div>
            <label class="alert-drill">
                <span><strong>This is a drill</strong><span>A large “DRILL” label and a softer sound</span></span>
                <input type="checkbox" name="is_drill" value="1" @checked(old('is_drill')) data-picker-drill>
            </label>
            {{-- Stays at the bottom of the screen on phones. --}}
            <div class="alert-send">
                <button type="submit"><span data-send-label>{{ old('is_drill') ? 'Send drill' : 'Send alert' }}</span></button>
            </div>
        </div>
    </div>
</form>
