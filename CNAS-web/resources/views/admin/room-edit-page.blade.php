{{-- Admin > Rooms > Edit: the name of one room, beside the same map as the list. The sign on the map follows what is typed
     (resources/js/buildings-page.js); saving works without it. Needs $room with `building`, and $next (the room after it in
     the list, or null). --}}
@extends('layout.admin-layout')
@use('App\Models\Room')
@use('Illuminate\Support\Number')

@php
    $breadcrumbs = [['label' => $room->name]];
    $list = route('admin.rooms.index').'#place-'.$room->code;
@endphp

@section('title', $room->name)
@section('heading', 'Edit room')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        @include('portal.page-title', [
            'title' => 'Rooms',
            'lead' => 'The name students read on the map and search for.',
        ])

        <div class="bldg-fit"><div class="bldg" data-buildings data-rooms data-map-url="{{ route('api.map') }}" data-editing="{{ $room->code }}">
            @include('admin.place-map')

            <section class="bldg-panel" aria-labelledby="place-heading">
                <form method="POST" action="{{ route('admin.rooms.update', $room) }}" novalidate data-submit-once data-clear-errors data-names class="bldg-edit" aria-labelledby="place-heading">
                    @csrf
                    @method('PUT')
                    <a href="{{ $list }}" class="bldg-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>All rooms</a>
                    <div class="bldg-edit-head">
                        @include('admin.place-block', ['building' => $room->building, 'lit' => $room->floor])
                        <div>
                            <h2 id="place-heading">{{ $room->name }}</h2>
                            <p>{{ $room->type->label() }}, {{ Number::ordinal($room->floor) }} floor, {{ $room->building->name }}</p>
                        </div>
                    </div>

                    <div class="bldg-field">
                        <div>
                            <label for="name">Name</label>
                            @include('partials.char-counter', ['for' => 'name', 'max' => Room::NAME_MAX, 'value' => old('name', $room->name)])
                        </div>
                        <input id="name" name="name" type="text" required maxlength="{{ Room::NAME_MAX }}" autocomplete="off" value="{{ old('name', $room->name) }}" data-saved="{{ $room->name }}" class="login-input"
                            @error('name') aria-invalid="true" aria-describedby="name-error" autofocus @else @if (session('status')) autofocus @endif @enderror>
                        @error('name') <p id="name-error" data-error-for="name" class="mt-1.5 text-xs text-red-600">{{ $message }}</p> @enderror
                    </div>

                    @include('admin.place-edit-foot', ['saveAndNext' => route('admin.rooms.update', [$room, 'next' => $next?->code])])
                </form>
            </section>
        </div></div>
    </div>
@endsection
