{{-- Admin > 360° photos > Edit on the map: the campus with every photo as a dot, and beside it the open photo with its
     north, name, floor and "Show to users". One bar at the bottom holds every change that is not saved, each with its own
     way back; "Save" sends them in one request (resources/js/panorama-map-editor.js). Moving a dot needs a big screen, so
     a phone gets a line that says so. Look: resources/css/panorama-editor.css on the sheet of Buildings. --}}
@extends('layout.admin-layout')
@use('App\Models\Panorama')

@php
    $breadcrumbs = [['label' => 'Edit on the map']];
@endphp

@section('title', 'Edit 360° photos on the map')
@section('heading', 'Edit 360° photos on the map')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0">
                <h1 class="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">Edit on the map</h1>
                @if ($points->isNotEmpty())
                    <p class="mt-1 text-sm text-pretty text-text-muted max-lg:hidden">Press a dot to open its photo. Drag the gold dot to move that photo.</p>
                @endif
            </div>
            <a href="{{ route('admin.panoramas.index') }}" class="btn btn-soft" data-back>Back to the photos</a>
        </div>

        @if ($points->isEmpty())
            <div class="edit-none"><h2>No photos yet</h2><p>Upload the first 360° photo on the list of photos. Then place it here.</p></div>
        @else
            <div class="edit-small"><h2>Open this page on a computer</h2><p>Moving a photo and setting its north need a bigger screen and a mouse. The list of photos works here.</p></div>
            <noscript><p class="pano-noscript m-0">The map editor needs JavaScript. Turn it on, then reload the page.</p></noscript>

            <div class="bldg-fit edit-fit"><div class="bldg edit" data-panorama-map-editor
                data-points="{{ $points->toJson() }}" data-selected="{{ $selected }}" data-floor="{{ $floor }}"
                data-map-url="{{ route('api.map') }}" data-save-url="{{ route('admin.panoramas.batch') }}"
                data-replace-url="{{ route('admin.panoramas.replace', ['panorama' => '__CODE__']) }}">
                <div class="bldg-campus">
                    <div class="bldg-map" data-map></div>
                    <p class="bldg-note" data-note>Loading the map…</p>
                    <div class="folders edit-floors" role="group" aria-label="Floor" data-floors hidden></div>
                    <p class="edit-ask" data-ask hidden>Press a far place here that you can also see in the photo, like a gate or the corner of a building.</p>
                </div>

                <section class="bldg-panel spot" aria-labelledby="spot-name">
                    <header class="spot-head">
                        <button type="button" class="bldg-act" data-step="-1" aria-label="Photo before"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
                        <div><h2 id="spot-name" data-title></h2><p data-where aria-live="polite"></p></div>
                        <button type="button" class="bldg-act" data-step="1" aria-label="Next photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
                    </header>

                    <div class="spot-photo">
                        <div class="spot-viewer" data-viewer></div>
                        <svg data-overlay aria-hidden="true"></svg>
                        <i class="spot-line" data-line hidden aria-hidden="true"></i>
                        <div class="pano-failed" data-photo-failed role="alert" hidden>
                            <p>This photo can’t open right now. Check your connection and try again.</p>
                            <button type="button" class="btn btn-soft" data-retry>Try again</button>
                        </div>
                    </div>

                    <div class="spot-body">
                        {{-- North: how it is, or the steps to set it. The script fills it in. --}}
                        <div class="north" data-north></div>

                        <div class="spot-fields" data-fields>
                            <div class="f">
                                <label for="spot-rename">Name</label>
                                <input id="spot-rename" class="login-input" type="text" maxlength="{{ Panorama::NAME_MAX }}" autocomplete="off" spellcheck="false" aria-describedby="spot-rename-wrong" data-field="name">
                                <p id="spot-rename-wrong" class="spot-wrong" data-name-wrong hidden>Give the photo a name.</p>
                            </div>
                            <div class="f">
                                <label for="spot-floor">Floor</label>
                                <select id="spot-floor" class="login-input" data-field="floor">
                                    @for ($level = 1; $level <= $maxFloors; $level++)
                                        <option value="{{ $level }}">{{ Number::ordinal($level) }} floor</option>
                                    @endfor
                                </select>
                            </div>
                            <label class="set"><span><b>Show to users</b><small data-shown-why></small></span><input type="checkbox" role="switch" class="flip" data-field="shown"></label>
                            {{-- A new shot of this spot is sent at once; its name, place, north and visibility stay. --}}
                            <label class="bldg-act" title="A new, sharper shot of the same spot. Name, place and north stay."><span data-replace-label>Replace photo</span><input type="file" accept="image/jpeg" class="sr-only" data-replace></label>
                        </div>
                    </div>
                </section>

                <footer class="edit-foot">
                    <p class="edit-wrong" role="alert" data-save-wrong hidden></p>
                    <div class="edit-save" data-save></div>
                </footer>
            </div></div>
        @endif
    </div>
@endsection
