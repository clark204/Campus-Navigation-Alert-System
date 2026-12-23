{{-- "My schedule" (students) or "My classes" (faculty): add a class ($class is null) or edit one, with delete below
     the edit form. Beside the fields, the chosen day with the classes already on it and this one where it would go
     (js/class-form.js, css/class-form.css); without JavaScript the form works the same, without that day.
     $scheduleRoute, $scheduleName and $isStudent come from Portal\ClassScheduleController::portal(), $otherClasses from
     its otherClasses(). --}}
@extends('layout.portal-layout')
@use('App\Enums\ScheduleSource')
@use('App\Enums\Weekday')
@use('App\Http\Requests\Portal\SaveClassScheduleRequest')

@php
    $title = $class ? 'Edit class' : 'Add a class';
    $breadcrumbs = [['label' => $title]];

    $chosenDay = old('day', $class?->day->value);
    $chosenRoom = old('room_choice', $roomChoice['choice']);
    $label = 'mb-2 block text-sm font-semibold';
    $error = 'mt-2 text-sm font-medium text-red-700';
    // Lengths the end can be set to with one tap, in minutes.
    $lengths = [60 => '1 hour', 90 => '1½ hours', 120 => '2 hours', 180 => '3 hours'];
@endphp

@section('title', $title)
@section('heading', $scheduleName)

@section('content.portal')
    <div class="class-form flex flex-col gap-6">
        @include('portal.page-title', [
            'title' => $title,
            'lead' => match (true) {
                $class?->source === ScheduleSource::Cor => 'This class came from your COR. If you change it, your version is kept the next time you import a COR.',
                ! $class => 'One meeting at a time: a class that meets twice a week is added twice.',
                default => null,
            },
        ])

        <form method="POST" novalidate data-submit-once data-class-form data-classes="{{ $otherClasses->toJson() }}" class="class-form-layout"
            action="{{ $class ? route("{$scheduleRoute}.update", $class) : route("{$scheduleRoute}.store") }}">
            @csrf
            @if ($class)
                @method('PUT')
            @endif

            <div class="class-form-fields grid min-w-0 gap-6 rounded-2xl border border-border bg-surface p-5 sm:p-7">
                <div class="grid gap-x-4 gap-y-6 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <div>
                        <label for="subject" class="{{ $label }}">Subject</label>
                        <input id="subject" name="subject" type="text" required maxlength="50" autocomplete="off" spellcheck="false" placeholder="IT 119"
                            value="{{ old('subject', $class?->subject) }}" list="own-subjects" class="login-input text-base"
                            @error('subject') aria-invalid="true" aria-describedby="subject-error" @enderror>
                        @error('subject') <p id="subject-error" class="{{ $error }}">{{ $message }}</p> @enderror
                    </div>
                    <div>
                        <label for="section" class="{{ $label }}">
                            Section <span class="font-normal text-text-muted">(optional)</span>
                        </label>
                        <input id="section" name="section" type="text" maxlength="{{ SaveClassScheduleRequest::SECTION_MAX }}" autocomplete="off" spellcheck="false" placeholder="BSIT3B"
                            value="{{ old('section', $class?->section) }}" list="own-sections" class="login-input text-base"
                            @error('section') aria-invalid="true" aria-describedby="section-error" @enderror>
                        @error('section') <p id="section-error" class="{{ $error }}">{{ $message }}</p> @enderror
                    </div>
                    {{-- The ones already on the week, so the second meeting of a class is typed once. --}}
                    <datalist id="own-subjects">
                        @foreach ($otherClasses->pluck('subject')->unique() as $subject)
                            <option value="{{ $subject }}"></option>
                        @endforeach
                    </datalist>
                    <datalist id="own-sections">
                        @foreach ($otherClasses->pluck('section')->filter()->unique() as $section)
                            <option value="{{ $section }}"></option>
                        @endforeach
                    </datalist>
                </div>

                <fieldset class="min-w-0" @error('day') aria-describedby="day-error" @enderror>
                    <legend class="{{ $label }}">Day</legend>
                    <div class="class-days">
                        @foreach (Weekday::cases() as $day)
                            <label>
                                <input type="radio" name="day" value="{{ $day->value }}" required class="sr-only" data-day-label="{{ $day->label() }}" @checked($chosenDay === $day->value)>
                                <span><span aria-hidden="true">{{ substr($day->label(), 0, 3) }}</span><span class="sr-only">{{ $day->label() }}</span></span>
                            </label>
                        @endforeach
                    </div>
                    @error('day') <p id="day-error" class="{{ $error }}">{{ $message }}</p> @enderror
                </fieldset>

                <div>
                    <div class="grid grid-cols-2 gap-4">
                        @foreach (['starts_at' => 'Starts', 'ends_at' => 'Ends'] as $field => $name)
                            <div class="min-w-0">
                                <label for="{{ $field }}" class="{{ $label }}">{{ $name }}</label>
                                <input id="{{ $field }}" name="{{ $field }}" type="time" required value="{{ old($field, $class?->{$field}) }}" class="login-input text-base"
                                    @error($field) aria-invalid="true" aria-describedby="{{ $field }}-error" @enderror>
                                @error($field) <p id="{{ $field }}-error" class="{{ $error }}">{{ $message }}</p> @enderror
                            </div>
                        @endforeach
                    </div>
                    <div class="class-lengths" role="group" aria-label="How long the class is">
                        @foreach ($lengths as $minutes => $length)
                            <button type="button" data-length="{{ $minutes }}" aria-pressed="false">{{ $length }}</button>
                        @endforeach
                    </div>
                </div>

                {{-- Room: one choice (room_choice) among three that are no room on the map, and the map's rooms by building.
                     "Somewhere else" opens a box to type the place (css/class-form.css). --}}
                <fieldset class="class-room min-w-0" aria-describedby="room_choice-hint @error('room_choice') room_choice-error @enderror">
                    <legend class="{{ $label }}">Room</legend>
                    <div class="class-room-kinds">
                        @foreach ([
                            SaveClassScheduleRequest::CHOICE_TBA => 'Not announced yet',
                            SaveClassScheduleRequest::CHOICE_ONLINE => 'Online class',
                            SaveClassScheduleRequest::CHOICE_OTHER => 'Somewhere else',
                        ] as $choice => $name)
                            <label>
                                <input type="radio" name="room_choice" value="{{ $choice }}" class="sr-only" @checked($chosenRoom === $choice)>
                                <span>{{ $name }}</span>
                            </label>
                        @endforeach
                    </div>

                    <div class="class-room-other">
                        <label for="room_other" class="{{ $label }}">Where does it meet?</label>
                        <input id="room_other" name="room_other" type="text" maxlength="100" autocomplete="off" placeholder="Gym, Field"
                            value="{{ old('room_other', $roomChoice['other']) }}" class="login-input text-base"
                            @error('room_other') aria-invalid="true" aria-describedby="room_other-error" @enderror>
                        @error('room_other') <p id="room_other-error" class="{{ $error }}">{{ $message }}</p> @enderror
                    </div>

                    @if ($roomsByBuilding->isNotEmpty())
                        <div class="class-rooms">
                            <div class="class-rooms-find">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm5-2 4.5 4.5" /></svg>
                                <input type="search" data-room-find aria-label="Find a room on the campus map" placeholder="Or find a room on the map" autocomplete="off" spellcheck="false" enterkeyhint="done">
                            </div>
                            <div class="class-rooms-list" data-room-list>
                                @foreach ($roomsByBuilding as $building => $rooms)
                                    <div role="group" aria-label="{{ $building }}" data-room-building>
                                        <p aria-hidden="true">{{ $building }}</p>
                                        <div>
                                            @foreach ($rooms as $room)
                                                <label>
                                                    <input type="radio" name="room_choice" value="{{ $room->code }}" class="sr-only" data-room-name="{{ $room->name }}" @checked($chosenRoom === $room->code)>
                                                    <span>{{ $room->choiceLabel() }}</span>
                                                </label>
                                            @endforeach
                                        </div>
                                    </div>
                                @endforeach
                                <p data-room-none hidden>No room on the map has that name. Choose “Somewhere else” to type the place.</p>
                            </div>
                        </div>
                    @endif
                    <p id="room_choice-hint" class="mt-3 text-sm text-text-muted">A room on the map gets a Go button for directions. You can change the room later.</p>
                    @error('room_choice') <p id="room_choice-error" class="{{ $error }}">{{ $message }}</p> @enderror
                </fieldset>
            </div>

            <section class="class-day" data-class-day aria-labelledby="class-day-heading">
                <div class="flex items-baseline justify-between gap-3">
                    <h2 id="class-day-heading" class="font-semibold" data-day-name>Your day</h2>
                    <p class="text-sm text-text-muted" data-day-count></p>
                </div>
                <p class="mt-1 text-sm text-text-muted" data-day-hint></p>
                <div class="class-day-hours" data-day-hours aria-hidden="true"></div>
                <p role="status" class="class-day-clash" data-day-clash></p>
            </section>

            <div class="class-form-save flex flex-wrap items-center gap-3">
                <button type="submit" class="btn btn-primary max-sm:flex-1">
                    {{ $class ? 'Save class' : 'Add class' }}
                </button>
                <a href="{{ route("{$scheduleRoute}.index") }}" class="inline-flex min-h-12 items-center px-3 text-sm font-semibold text-text-muted underline-offset-4 hover:text-primary hover:underline">Cancel</a>
                @if ($class)
                    <button type="submit" form="delete-class" aria-describedby="delete-class-hint"
                        class="ml-auto inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-red-700 transition hover:bg-red-50">
                        <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                        Delete class
                    </button>
                    <span id="delete-class-hint" class="sr-only">Removes {{ $class->subject }} on {{ $class->day->label() }}, {{ $class->timeLabel() }} from your schedule.</span>
                @endif
            </div>
        </form>

        @if ($class)
            <form id="delete-class" method="POST" action="{{ route("{$scheduleRoute}.destroy", $class) }}"
                data-confirm="Delete {{ $class->subject }} on {{ $class->day->label() }} from your schedule?">
                @csrf
                @method('DELETE')
            </form>
        @endif
    </div>
@endsection
