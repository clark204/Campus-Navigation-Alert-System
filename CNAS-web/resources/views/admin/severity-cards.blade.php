{{-- The alert level picker: the three levels side by side, each with a small phone showing how much of the screen it
     takes, when to choose it and an example, then one line with what students get for the level selected. The line
     updates as the selection changes (severity-picker.js). Look: resources/css/alert-write.css.
     Inputs: $severities (AlertSeverity cases), $selected (AlertSeverity or null), optional $hint under the question. --}}
<fieldset data-severity-picker>
    <legend>How serious is it?</legend>
    @if (! empty($hint ?? null))
        <p class="alert-hint">{{ $hint }}</p>
    @endif

    <div class="alert-levels">
        @foreach ($severities as $level)
            <label style="--level: {{ $level->color() }}">
                <input type="radio" name="severity" value="{{ $level->value }}" data-students-get="{{ $level->studentsGet() }}"
                    @checked($selected === $level) class="sr-only">
                <svg viewBox="0 0 30 50" data-level="{{ $level->value }}" aria-hidden="true"><rect class="screen" x="1.5" y="1.5" width="27" height="47" rx="5" /><rect class="part" /></svg>
                <span>
                    <strong>{{ $level->label() }}</strong>
                    <span>{{ $level->description() }}</span>
                    <small>e.g. {{ $level->example() }}</small>
                </span>
            </label>
        @endforeach
    </div>

    <p data-students-get class="alert-hint" aria-live="polite">{{ $selected?->studentsGet() }}</p>
</fieldset>
