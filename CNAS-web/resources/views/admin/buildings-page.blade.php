{{-- Admin > Buildings: the campus map with the names on it, and beside it every place with its QR code and Edit. Every row
     is in the page: the script searches them and lights the pressed one up on the map (resources/js/buildings-page.js).
     The list and its links work without it. Look: resources/css/buildings.css. Needs $buildings. --}}
@extends('layout.admin-layout')
@use('App\Enums\BuildingType')
@use('Illuminate\Support\Str')

@php
    [$withFloors, $onTheGround] = $buildings->partition(fn ($building) => $building->type === BuildingType::Building);
    $groups = array_filter(['Buildings' => $withFloors, 'Other places' => $onTheGround], fn ($places) => $places->isNotEmpty());
@endphp

@section('title', 'Buildings')
@section('heading', 'Buildings')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        @include('portal.page-title', [
            'title' => 'Buildings',
            'lead' => 'Press a place to see its name on the map and what students hear in directions.',
        ])

        @if ($buildings->isEmpty())
            <p class="rounded-2xl border border-border bg-surface px-5 py-10 text-center text-sm">
                No buildings on the map yet. Bring the map file in on <a href="{{ route('admin.map.index') }}" class="font-semibold text-primary underline underline-offset-4">Map data</a> first.
            </p>
        @else
            <div class="bldg-fit"><div class="bldg" data-buildings data-map-url="{{ route('api.map') }}">
                @include('admin.place-map')

                <section class="bldg-panel" aria-labelledby="places-heading">
                    <h2 id="places-heading" class="sr-only">All places</h2>
                    @include('admin.place-search', ['what' => 'place', 'count' => $buildings->count()])

                    <div class="bldg-list" id="places" data-list>
                        @foreach ($groups as $title => $places)
                            <div data-group>
                                <h3>{{ $title }}<span data-count>{{ $places->count() }}</span></h3>
                                <ul role="list">
                                    @foreach ($places as $building)
                                        <li class="bldg-row" id="place-{{ $building->code }}" data-place="{{ $building->code }}"
                                            data-search="{{ mb_strtolower($building->name.' '.$building->code.' '.$building->landmark_name.' '.$building->type->label()) }}">
                                            @include('admin.place-block')
                                            {{-- The script turns it on once there is a map to show the place on. --}}
                                            <button type="button" class="bldg-name" data-press aria-pressed="false" disabled>
                                                <b title="{{ $building->name }}">{{ $building->name }}</b>
                                                <span class="bldg-says">
                                                    @if (! $building->landmark_name || $building->type === BuildingType::Evacuation)
                                                        <span>Not said in directions</span>
                                                    @else
                                                        <span>{{ $building->type === BuildingType::Building && $building->floors ? $building->floors.' '.Str::plural('floor', $building->floors) : $building->type->label() }}</span>
                                                        <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6" /></svg><span class="sr-only">In directions: </span>{{ $building->landmark_name }}</span>
                                                    @endif
                                                </span>
                                            </button>
                                            @include('admin.place-actions', ['name' => $building->name, 'qr' => route('admin.buildings.qr', $building), 'edit' => route('admin.buildings.edit', $building)])
                                        </li>
                                    @endforeach
                                </ul>
                            </div>
                        @endforeach
                        <div class="bldg-none" data-none hidden>
                            <p>No place has that name.</p>
                            <button type="button" data-show-all>Show all {{ $buildings->count() }}</button>
                        </div>
                    </div>
                </section>
            </div></div>
        @endif
    </div>
@endsection
