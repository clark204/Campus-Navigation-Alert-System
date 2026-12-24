{{-- Admin > 360° photos: every photo as a tile, by the place it is near, beside the campus map. A press opens it over the map,
     where it can be shown to users or hidden, edited, replaced and deleted (resources/js/panoramas-list.js). New ones are
     uploaded here (or a folder of them with php artisan panoramas:import), then placed and turned to north on the map editor.
     Look: resources/css/panoramas.css on the sheet of Buildings. Needs $photos and $groups (PanoramaController::listed). --}}
@extends('layout.admin-layout')
@use('Illuminate\Support\Str')

@section('title', '360° photos')
@section('heading', '360° photos')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
            @include('portal.page-title', [
                'title' => '360° photos',
                'lead' => $photos->isEmpty() ? null : 'Press a photo, or a dot on the map, to look around from there.',
            ])
            @if ($photos->isNotEmpty())
                <div class="pano-head flex flex-wrap gap-2.5">
                    <button type="button" class="btn btn-soft" data-open-replace aria-haspopup="dialog" aria-controls="replace-modal">Replace photos</button>
                    <button type="button" class="btn btn-primary" data-open-upload aria-haspopup="dialog" aria-controls="upload-modal">Upload photo</button>
                </div>
            @endif
        </div>

        @if ($errors->replace->any())
            <p role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                The photo was not replaced: {{ $errors->replace->first('photo') }}
            </p>
        @endif

        @error('is_visible')
            <p role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{{ $message }}</p>
        @enderror

        {{-- The upload form, in a dialog opened from "Upload photo". It opens again by itself when the server sends the
             errors back (panoramas-upload.js), so they are not lost. --}}
        @php($reopen = $errors->hasAny(['photo', 'name']) || $tooLarge !== null)
        <div id="upload-modal" data-upload-modal role="dialog" aria-modal="true" aria-labelledby="upload-title"
            @unless ($reopen) hidden @endunless @if ($reopen) data-reopen @endif
            class="fixed inset-0 z-[900] flex items-center justify-center bg-neutral-950/60 p-4">
            <div class="grid w-full max-w-lg gap-4 rounded-2xl border border-border bg-surface p-5 shadow-2xl">
                <div class="flex items-start justify-between gap-3">
                    <div>
                        <h2 id="upload-title" class="font-semibold">Upload a photo</h2>
                        <p class="mt-1 text-sm text-text-muted">
                            A full 360° JPEG (twice as wide as it is tall), up to {{ $maxSize }}. It's placed by the GPS in the photo; you'll check the position and set north on the map next.
                        </p>
                    </div>
                    <button type="button" data-upload-close aria-label="Close the upload"
                        class="grid size-9 shrink-0 place-items-center rounded-full text-text-muted transition hover:bg-bg-light hover:text-primary">
                        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
                    </button>
                </div>
                <form method="POST" action="{{ route('admin.panoramas.store') }}" enctype="multipart/form-data" novalidate
                    data-panorama-upload data-max-bytes="{{ $maxBytes }}" data-too-big="{{ \App\Http\Requests\Admin\StorePanoramaRequest::tooBigMessage() }}"
                    class="grid gap-3">
                    @csrf
                    <input type="hidden" name="idempotency_key" value="{{ $idempotencyKey }}">
                    <div class="min-w-0">
                        <label for="photo" class="mb-1.5 block text-xs font-semibold">Photo</label>
                        <input id="photo" name="photo" type="file" accept="image/jpeg" required
                            class="block w-full text-sm text-text-muted file:mr-3 file:rounded-lg file:border file:border-border file:bg-bg-light file:px-3 file:py-2 file:text-sm file:font-semibold file:text-text-primary"
                            aria-describedby="photo-error" @if ($tooLarge || $errors->has('photo')) aria-invalid="true" @endif>
                    </div>
                    <div class="min-w-0">
                        <div class="mb-1.5 flex items-baseline justify-between gap-3">
                            <label for="name" class="text-xs font-semibold">Name <span class="font-normal text-text-muted">(optional)</span></label>
                            @include('partials.char-counter', ['for' => 'name', 'max' => \App\Models\Panorama::NAME_MAX, 'value' => old('name')])
                        </div>
                        <input id="name" name="name" type="text" maxlength="{{ \App\Models\Panorama::NAME_MAX }}" value="{{ old('name') }}" placeholder="e.g. Main walkway by the gate" class="login-input"
                            @error('name') aria-invalid="true" aria-describedby="name-error" @enderror>
                    </div>
                    <p id="photo-error" data-upload-error role="alert" class="text-sm text-red-600 empty:hidden">{{ $tooLarge ?? $errors->first('photo') }}</p>
                    @error('name') <p id="name-error" class="text-xs text-red-600">{{ $message }}</p> @enderror
                    <div class="flex flex-wrap justify-end gap-2">
                        <button type="button" data-upload-close
                            class="rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:border-primary hover:text-primary">
                            Cancel
                        </button>
                        <button type="submit" data-upload-submit
                            class="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:cursor-wait disabled:opacity-70">
                            Upload
                        </button>
                    </div>
                </form>
            </div>
        </div>

        @if ($photos->isNotEmpty())
            {{-- "Replace photos": new, sharper shots of photos already here. Each file replaces the photo whose number is in
                 its name (p3.jpg → pn3); they are sent one by one (panoramas-replace.js). --}}
            <div id="replace-modal" data-replace-modal hidden role="dialog" aria-modal="true" aria-labelledby="replace-title"
                data-points="{{ $photos->map(fn ($photo) => ['code' => $photo['code'], 'name' => $photo['name']])->toJson() }}"
                data-replace-url="{{ route('admin.panoramas.replace', ['panorama' => '__CODE__']) }}"
                data-max-bytes="{{ $maxBytes }}" data-too-big="{{ \App\Http\Requests\Admin\StorePanoramaRequest::tooBigMessage() }}"
                class="fixed inset-0 z-[900] flex items-center justify-center bg-neutral-950/60 p-4">
                <div class="grid max-h-[90dvh] w-full max-w-lg grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-4 rounded-2xl border border-border bg-surface p-5 shadow-2xl">
                    <div class="flex items-start justify-between gap-3">
                        <div>
                            <h2 id="replace-title" class="font-semibold">Replace photos</h2>
                            <p class="mt-1 text-sm text-text-muted">
                                Pick the new photos. Each one replaces the photo with the number in its file name: p3.jpg replaces pn3. Positions, north, names and visibility stay as they are, so use a new shot of the same spot.
                            </p>
                        </div>
                        <button type="button" data-replace-close aria-label="Close"
                            class="grid size-9 shrink-0 place-items-center rounded-full text-text-muted transition hover:bg-bg-light hover:text-primary">
                            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
                        </button>
                    </div>
                    <div class="min-w-0">
                        <label for="replace-files" class="mb-1.5 block text-xs font-semibold">Photos <span class="font-normal text-text-muted">(JPEG, up to {{ $maxSize }} each)</span></label>
                        <input id="replace-files" data-replace-files type="file" accept="image/jpeg" multiple
                            class="block w-full text-sm text-text-muted file:mr-3 file:rounded-lg file:border file:border-border file:bg-bg-light file:px-3 file:py-2 file:text-sm file:font-semibold file:text-text-primary">
                    </div>
                    <ul data-replace-rows hidden aria-live="polite" class="min-h-0 divide-y divide-border overflow-y-auto rounded-xl border border-border px-3"></ul>
                    <div class="flex flex-wrap items-center justify-end gap-2">
                        <p data-replace-summary role="status" class="mr-auto text-sm text-text-muted"></p>
                        <button type="button" data-replace-close
                            class="rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:border-primary hover:text-primary">
                            Close
                        </button>
                        <button type="button" data-replace-start disabled
                            class="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40">
                            Replace photos
                        </button>
                    </div>
                </div>
            </div>
        @endif

        <div class="bldg-fit"><div class="bldg pano" data-panoramas-list data-map-url="{{ route('api.map') }}"
            @if ($photos->isNotEmpty()) data-photos="{{ $photos->toJson() }}" @endif>
            <div class="bldg-campus">
                @if ($photos->isNotEmpty())
                    <div class="pano-photo" data-photo hidden>
                        <div class="pano-viewer" data-viewer></div>
                        <div class="pano-failed" data-photo-failed role="alert" hidden>
                            <p>This photo can’t open right now. Check your connection and try again.</p>
                            <button type="button" class="btn btn-soft" data-retry>Try again</button>
                        </div>
                        <button type="button" class="pano-close" data-close aria-label="Close the photo">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                        </button>
                    </div>
                    {{-- For the photo that is open: the script fills in its words and its code in the addresses. --}}
                    <div class="pano-bar" data-bar hidden>
                        <div class="pano-who"><h2 data-name></h2><p data-where></p></div>
                        <form method="POST" data-visibility data-url="{{ route('admin.panoramas.visibility', '__CODE__') }}">
                            @csrf
                            @method('PATCH')
                            <input type="hidden" name="is_visible">
                            <button type="submit" class="pano-switch" role="switch" aria-checked="false" data-shown><i aria-hidden="true"></i><span data-shown-label></span></button>
                        </form>
                        <div class="pano-acts">
                            <a class="bldg-act" data-edit data-url="{{ route('admin.panoramas.map', ['photo' => '__CODE__']) }}">Edit</a>
                            <form method="POST" enctype="multipart/form-data" data-replace-one data-url="{{ route('admin.panoramas.replace', '__CODE__') }}">
                                @csrf
                                <label class="bldg-act"><span data-replace-label>Replace photo</span><input type="file" name="photo" accept="image/jpeg" class="sr-only"></label>
                            </form>
                            <form method="POST" data-delete data-confirm data-submit-once data-url="{{ route('admin.panoramas.destroy', '__CODE__') }}">
                                @csrf
                                @method('DELETE')
                                <button type="submit" class="bldg-act pano-delete">Delete</button>
                            </form>
                        </div>
                        <p class="pano-unsaved" role="alert" data-unsaved></p>
                    </div>
                @endif
                <div class="pano-map">
                    <div class="bldg-map" data-campus></div>
                    <p class="bldg-note" data-map-note>Loading the map…</p>
                    @if ($photos->isNotEmpty())
                        @php($hidden = $photos->where('is_visible', false)->count())
                        <p class="bldg-note pano-legend" data-legend hidden>
                            @if ($hidden === 0)
                                <i></i>{{ $photos->count() === 1 ? 'The photo is' : "All {$photos->count()} photos are" }} shown to users
                            @else
                                <i></i>{{ $photos->count() - $hidden }} shown to users <i data-off></i>{{ $hidden }} not shown
                            @endif
                        </p>
                    @endif
                </div>
            </div>

            @if ($photos->isEmpty())
                <section class="bldg-panel" aria-labelledby="empty-heading">
                    <div class="pano-empty">
                        <h2 id="empty-heading">No 360° photos yet</h2>
                        @if ($hasMap)
                            <p>With photos of the walkways, students can look around a place before they walk there.</p>
                            <ol role="list">
                                <li><b>Upload a photo</b> from a 360 camera app. Its GPS puts it on the map.</li>
                                <li><b>Check the spot and set north</b> on the map editor.</li>
                                <li><b>Show it to users.</b> Until then only admins see it.</li>
                            </ol>
                            <button type="button" class="btn btn-primary" data-open-upload aria-haspopup="dialog" aria-controls="upload-modal">Upload photo</button>
                        @else
                            <p>Photos stand on the campus map, and there is no map yet. Bring the map file in first.</p>
                            <a href="{{ route('admin.map.index') }}" class="btn btn-primary">Go to Map data</a>
                        @endif
                    </div>
                </section>
            @else
                <section class="bldg-panel" aria-labelledby="places-heading">
                    <h2 id="places-heading" class="sr-only">All photos</h2>
                    @include('admin.place-search', ['what' => 'photo', 'count' => $photos->count()])
                    <noscript><p class="pano-noscript">Opening, changing and uploading photos needs JavaScript. Turn it on in the settings of your browser, then reload this page.</p></noscript>

                    <div class="bldg-list" id="places" data-list>
                        <div data-groups>
                            @foreach ($groups as $title => $found)
                                <div data-group>
                                    <h3>{{ $title }}<span data-count>{{ $found->count() }}</span></h3>
                                    <ul role="list" class="pano-tiles">
                                        @foreach ($found as $photo)
                                            <li data-place="{{ $photo['code'] }}" data-search="{{ $photo['search'] }}">
                                                <button type="button" class="pano-tile" data-press aria-pressed="false" disabled>
                                                    <span class="pano-still">
                                                        <img src="{{ $photo['thumb'] }}" alt="" width="640" height="320" loading="lazy" decoding="async">
                                                        @if ($photo['needs']) <em>{{ $photo['needs'] }}</em> @endif
                                                    </span>
                                                    <b title="{{ $photo['name'] }}">{{ $photo['name'] }}</b>
                                                </button>
                                            </li>
                                        @endforeach
                                    </ul>
                                </div>
                            @endforeach
                        </div>
                        <div class="bldg-none" data-none hidden>
                            <p>No photo matches that.</p>
                            <button type="button" data-show-all>Show all {{ $photos->count() }}</button>
                        </div>
                    </div>
                </section>
            @endif
        </div></div>
    </div>
@endsection
