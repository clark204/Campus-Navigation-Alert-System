{{-- The fields of an emergency contact form (Settings): adding one ($saved null) or editing $saved. $bag is the form's
     own error bag (SaveEmergencyContactRequest::errorBagFor) and $fieldId prefixes the input ids. Previous input is only
     used after this form failed, since every contact's form has the same field names. --}}
@foreach ([
    ['name', 'Name', ['type' => 'text', 'required' => true, 'maxlength' => 100, 'placeholder' => 'e.g. Campus security']],
    ['phone', 'Number', ['type' => 'tel', 'maxlength' => 30, 'inputmode' => 'tel', 'placeholder' => 'e.g. +63 912-345-6789']],
    ['note', 'Note, if it helps', ['type' => 'text', 'maxlength' => 60, 'placeholder' => 'Where they are, or when they answer']],
] as [$field, $name, $attributes])
    <div @class(['f', 'f-wide' => $field === 'note'])>
        <label for="{{ $fieldId }}-{{ $field }}">{{ $name }}</label>
        <input id="{{ $fieldId }}-{{ $field }}" name="{{ $field }}" autocomplete="off" class="login-input" value="{{ $errors->getBag($bag)->any() ? old($field) : $saved?->{$field} }}"
            {{ new \Illuminate\View\ComponentAttributeBag($attributes) }}
            @error($field, $bag) aria-invalid="true" aria-describedby="{{ $fieldId }}-{{ $field }}-error" @enderror>
        @error($field, $bag) <p id="{{ $fieldId }}-{{ $field }}-error" class="f-wrong">{{ $message }}</p> @enderror
    </div>
@endforeach
