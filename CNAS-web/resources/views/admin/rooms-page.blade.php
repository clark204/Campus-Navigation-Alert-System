{{-- Admin > Rooms: the same sheet as Admin > Buildings, with the rooms under their buildings. A press shows the room on the map
     (resources/js/buildings-page.js). The list and its links work without it. Look: resources/css/buildings.css. Needs
     $buildings (code => its rooms, each with `building`). --}}
@extends('layout.admin-layout')
@use('Illuminate\Support\Number')

@section('title', 'Rooms')
@section('heading', 'Rooms')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        @include('portal.page-title', [
            'title' => 'Rooms',
            'lead' => 'Press a room to see where it is on the map and the name students read there.',
        ])

        @if ($buildings->isEmpty())
            <p class="rounded-2xl border border-border bg-surface px-5 py-10 text-center text-sm">
                No rooms on the map yet. Bring the map file in on <a href="{{ route('admin.map.index') }}" class="font-semibold text-primary underline underline-offset-4">Map data</a> first.
            </p>
        @else
            @php($count = $buildings->flatten()->count())
            <div class="bldg-fit"><div class="bldg" data-buildings data-rooms data-map-url="{{ route('api.map') }}">
                @include('admin.place-map')

                <section class="bldg-panel" aria-labelledby="places-heading">
                    <h2 id="places-heading" class="sr-only">All rooms</h2>
                    @include('admin.place-search', ['what' => 'room', 'count' => $count])

                    <div class="bldg-list" id="places" data-list>
                        @foreach ($buildings as $code => $rooms)
                            <div data-group="{{ $code }}">
                                <h3>{{ $rooms->first()->building->name }}<span data-count>{{ $rooms->count() }}</span></h3>
                                <ul role="list">
                                    @foreach ($rooms as $room)
                                        @php($floor = Number::ordinal($room->floor).' floor')
                                        <li class="bldg-row" id="place-{{ $room->code }}" data-place="{{ $room->code }}"
                                            data-search="{{ mb_strtolower($room->name.' '.$room->code.' '.$room->building->name.' '.$room->type->label().' '.$floor) }}">
                                            @include('admin.place-block', ['building' => $room->building, 'lit' => $room->floor])
                                            {{-- The script turns it on once there is a map to show the room on. --}}
                                            <button type="button" class="bldg-name" data-press aria-pressed="false" disabled>
                                                <b title="{{ $room->name }}">{{ $room->name }}</b>
                                                <span class="bldg-says"><span>{{ $room->type->label() }}, {{ $floor }}</span></span>
                                            </button>
                                            @include('admin.place-actions', ['name' => $room->name, 'qr' => route('admin.rooms.qr', $room), 'edit' => route('admin.rooms.edit', $room)])
                                        </li>
                                    @endforeach
                                </ul>
                            </div>
                        @endforeach
                        <div class="bldg-none" data-none hidden>
                            <p>No room matches that.</p>
                            <button type="button" data-show-all>Show all {{ $count }}</button>
                        </div>
                    </div>
                </section>
            </div></div>
        @endif
    </div>
@endsection
