{{-- Admin > Buildings > Edit: the names of one place, beside the same map as the list. The sign on the map and the sentence
     follow what is typed (resources/js/buildings-page.js); saving works without it. Needs $building with rooms_count, $next
     (the place after it in the list, or null) and $others (the names of the other places, for the warning). --}}
@extends('layout.admin-layout')
@use('App\Enums\BuildingType')
@use('App\Models\Building')
@use('Illuminate\Support\Str')

@php
    $breadcrumbs = [['label' => $building->name]];
    $list = route('admin.buildings.index').'#place-'.$building->code;
    $spoken = trim((string) old('landmark_name', $building->landmark_name));
    $facts = [
        $building->type !== BuildingType::Building ? $building->type->label() : null,
        $building->type === BuildingType::Building && $building->floors ? $building->floors.' '.Str::plural('floor', $building->floors) : null,
        $building->rooms_count ? $building->rooms_count.' '.Str::plural('room', $building->rooms_count) : null,
    ];
@endphp

@section('title', $building->name)
@section('heading', 'Edit building')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        @include('portal.page-title', [
            'title' => 'Buildings',
            'lead' => 'What students read on the map, and what they hear in directions.',
        ])

        <div class="bldg-fit"><div class="bldg" data-buildings data-map-url="{{ route('api.map') }}" data-editing="{{ $building->code }}">
            @include('admin.place-map')

            <section class="bldg-panel" aria-labelledby="place-heading">
                <form method="POST" action="{{ route('admin.buildings.update', $building) }}" novalidate data-submit-once data-clear-errors data-names data-others="{{ $others->toJson() }}" class="bldg-edit" aria-labelledby="place-heading">
                    @csrf
                    @method('PUT')
                    <a href="{{ $list }}" class="bldg-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>All places</a>
                    <div class="bldg-edit-head">
                        @include('admin.place-block')
                        <div>
                            <h2 id="place-heading">{{ $building->name }}</h2>
                            <p>{{ implode(', ', array_filter($facts)) }}</p>
                        </div>
                    </div>

                    <div class="bldg-field">
                        <div>
                            <label for="name">Name on the map</label>
                            @include('partials.char-counter', ['for' => 'name', 'max' => Building::NAME_MAX, 'value' => old('name', $building->name)])
                        </div>
                        <input id="name" name="name" type="text" required maxlength="{{ Building::NAME_MAX }}" autocomplete="off" value="{{ old('name', $building->name) }}" data-saved="{{ $building->name }}" class="login-input"
                            @error('name') aria-invalid="true" aria-describedby="name-error" autofocus @else @if (session('status')) autofocus @endif @enderror>
                        @error('name') <p id="name-error" data-error-for="name" class="mt-1.5 text-xs text-red-600">{{ $message }}</p> @enderror
                        <p class="bldg-clash" role="status" data-clash="name"></p>
                    </div>

                    @if ($building->type === BuildingType::Evacuation)
                        <p class="bldg-heard">Directions don’t say the name of an evacuation area.</p>
                    @else
                        <div class="bldg-field">
                            <div>
                                <label for="landmark_name">Name in directions</label>
                                @include('partials.char-counter', ['for' => 'landmark_name', 'max' => Building::LANDMARK_MAX, 'value' => old('landmark_name', $building->landmark_name)])
                            </div>
                            <input id="landmark_name" name="landmark_name" type="text" maxlength="{{ Building::LANDMARK_MAX }}" autocomplete="off" value="{{ old('landmark_name', $building->landmark_name) }}" data-saved="{{ $building->landmark_name }}"
                                placeholder="the Library" class="login-input" @error('landmark_name') aria-invalid="true" aria-describedby="landmark-error" @if (! $errors->has('name')) autofocus @endif @else aria-describedby="spoken-hint heard" @enderror>
                            @error('landmark_name') <p id="landmark-error" data-error-for="landmark_name" class="mt-1.5 text-xs text-red-600">{{ $message }}</p> @enderror
                            <p class="bldg-clash" role="status" data-clash="landmark_name"></p>
                            <p id="spoken-hint" class="bldg-hint">As people say it: “the Library”, not “Library”.</p>
                            <div class="bldg-heard">
                                <p id="heard">
                                    <span data-said @if ($spoken === '') hidden @endif>“Turn left near <mark data-spoken>{{ $spoken }}</mark>.”</span>
                                    <span data-unsaid @if ($spoken !== '') hidden @endif>Left empty, turns near it are not named.</span>
                                </p>
                                <button type="button" data-listen hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11" /></svg>Listen</button>
                            </div>
                        </div>
                    @endif

                    @include('admin.place-edit-foot', ['saveAndNext' => route('admin.buildings.update', [$building, 'next' => $next?->code])])
                </form>
            </section>
        </div></div>
    </div>
@endsection
