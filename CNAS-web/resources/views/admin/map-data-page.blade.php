{{-- Admin > Map data: the campus map as it is now with how many of each part it has, and beside it how to change it
     (download, edit in JOSM, bring it back), or after an import what changed (admin/map-data-report). The script draws
     the map and shows the chosen file (resources/js/map-data-page.js); the steps and the import work without it.
     Look: resources/css/map-data.css. Needs $counts (CampusMap::counts). --}}
@extends('layout.admin-layout')
@use('Illuminate\Support\Str')

@php
    $report = session('importReport');
@endphp

@section('title', 'Map data')
@section('heading', 'Map data')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        @include('portal.page-title', [
            'title' => 'Map data',
            'lead' => 'Download the campus map, change it in JOSM, then bring the file back.',
        ])

        <div class="map-data" data-map-data data-map-url="{{ route('api.map') }}" data-state="{{ $report ? 'done' : 'ready' }}">
            <section class="map-data-campus" aria-label="The campus map now">
                <div class="map-data-map" data-campus role="region" aria-label="Map of the campus"></div>
                <div class="map-data-legend" role="group" aria-label="Show on the map">
                    @foreach ($counts as $part => $count)
                        <button type="button" aria-pressed="false" data-part="{{ $part }}">
                            @include('admin.map-part-swatch', ['part' => $part])
                            <span><b>{{ $count }}</b> {{ Str::plural($part, $count) }}</span>
                        </button>
                    @endforeach
                </div>
            </section>

            @if ($report)
                @include('admin.map-data-report', ['report' => $report])
            @else
                <section class="map-data-trip" aria-labelledby="trip-heading">
                    <h2 id="trip-heading" class="sr-only">Change the map</h2>
                    <ol class="map-trip">
                        <li>
                            <span class="map-trip-stop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3" /></svg></span>
                            <div>
                                <h3>Download the map</h3>
                                <p>Everything on the map right now, in one file.</p>
                                <a href="{{ route('admin.map.export') }}" class="btn btn-primary">Download campus.geojson</a>
                            </div>
                        </li>
                        <li>
                            <span class="map-trip-stop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19zM14.5 6l3.5 3.5" /></svg></span>
                            <div>
                                <h3>Edit it in JOSM</h3>
                                <p>Change shapes, floors and positions there. Names are changed here, on <a href="{{ route('admin.buildings.index') }}">Buildings</a> and <a href="{{ route('admin.rooms.index') }}">Rooms</a>.</p>
                            </div>
                        </li>
                        <li>
                            <span class="map-trip-stop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0L8 7m4-4 4 4M4 17v3h16v-3" /></svg></span>
                            <div>
                                <h3>Bring it back</h3>
                                <p>Nothing is deleted, and names already on the map stay the same.</p>
                                <form method="POST" action="{{ route('admin.map.import') }}" enctype="multipart/form-data" data-submit-once data-map-import novalidate>
                                    @csrf
                                    {{-- The field lies over the whole box, so a click or a drop anywhere on it works without a script. --}}
                                    <div class="map-drop" data-drop @error('file') data-bad @enderror>
                                        <input id="file" name="file" type="file" accept=".geojson,application/geo+json" required aria-describedby="file-error" aria-invalid="{{ $errors->has('file') ? 'true' : 'false' }}" @error('file') autofocus @enderror>
                                        <label for="file" class="map-drop-empty">
                                            <b>Choose campus.geojson</b>
                                            <span class="map-drop-or">or drop it here</span>
                                        </label>
                                        <span class="map-drop-file" data-chosen hidden>
                                            <span><b data-file-name></b> <small data-file-size></small></span>
                                            <u aria-hidden="true">Change</u>
                                        </span>
                                    </div>
                                    <p id="file-error" class="map-drop-error" role="alert" data-file-error>{{ $errors->first('file') }}</p>
                                    <button type="submit" class="btn btn-primary map-import-button">Import the map</button>
                                </form>
                            </div>
                        </li>
                    </ol>
                </section>
            @endif
        </div>
    </div>
@endsection
