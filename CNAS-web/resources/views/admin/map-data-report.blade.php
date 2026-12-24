{{-- Admin > Map data after an import, in place of the steps: what changed, by name, the ones to check first. A press on a
     name shows its place on the map (resources/js/map-data-page.js). Look: resources/css/map-data.css.
     Needs $report (CampusMapFile::import). --}}
@php
    $groups = [
        'duplicates' => ['Please check', 'Added as new, but this name is already on the map.'],
        'added' => ['Added', null],
        'updated' => ['Updated', null],
        'matched' => ['Redrawn', 'Matched by name, so they kept their code.'],
        'kept' => ['Not in the file', 'Still on the map. Nothing was deleted.'],
    ];
    $parts = ['Building' => 'building', 'Path' => 'walkway', 'Room' => 'room', 'Stair' => 'stair'];
    $changed = collect($report)->except('kept')->flatten(1)->isNotEmpty();
@endphp
<section class="map-data-report" aria-labelledby="report-heading">
    <div class="map-report-head">
        <span class="alert-quiet"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
        <div>
            <h2 id="report-heading">{{ $changed ? 'The map is updated' : 'Nothing changed' }}</h2>
            @if ($changed)
                <p data-on-map>What changed is gold. Press a name to find it.</p>
            @else
                <p>The shapes, floors and positions are the same as on the map. Names are changed on Buildings and Rooms.</p>
            @endif
        </div>
    </div>
    <div class="map-report-list">
        @foreach ($groups as $key => [$title, $note])
            @continue($report[$key] === [])
            <section @if ($key === 'duplicates') data-check @endif>
                <h3>{{ $title }} <span>{{ count($report[$key]) }}</span></h3>
                @if ($note) <p>{{ $note }}</p> @endif
                <ul>
                    @foreach ($report[$key] as $item)
                        <li>
                            <button type="button" aria-pressed="false" data-item="{{ $item['code'] }}" @if ($key !== 'kept') data-changed @endif>
                                @include('admin.map-part-swatch', ['part' => $parts[$item['kind']]])
                                <span title="{{ $item['name'] }}">{{ $item['name'] }}</span>
                                <small>{{ $item['code'] }}</small>
                            </button>
                        </li>
                    @endforeach
                </ul>
            </section>
        @endforeach
    </div>
    <div class="map-report-foot"><a href="{{ route('admin.map.index') }}" class="btn btn-soft">Import another file</a></div>
</section>
