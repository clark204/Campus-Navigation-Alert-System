@extends('layout.admin-layout')

@php
    $breadcrumbs = [['label' => $building->name]];
@endphp

@section('title', $building->name)
@section('heading', 'Edit building')

@section('content.admin')
    <div class="flex flex-col gap-6">
        <div>
            <h1 class="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">{{ $building->name }}</h1>
            <p class="mt-1 text-sm text-text-muted tabular-nums">
                {{ $building->code }} · {{ $building->type->label() }}@if ($building->floors) · {{ $building->floors }} {{ \Illuminate\Support\Str::plural('floor', $building->floors) }}@endif
            </p>
        </div>

        <section aria-labelledby="names-heading" class="rounded-2xl border border-border bg-surface p-5">
            <h2 id="names-heading" class="font-semibold">Names</h2>
            <form method="POST" action="{{ route('admin.buildings.update', $building) }}" novalidate data-submit-once class="mt-4 grid gap-4">
                @csrf
                @method('PUT')

                <div>
                    <div class="mb-1.5 flex items-baseline justify-between gap-3">
                        <label for="name" class="text-xs font-semibold text-text-primary">Name</label>
                        @include('partials.char-counter', ['for' => 'name', 'max' => \App\Models\Building::NAME_MAX, 'value' => old('name', $building->name)])
                    </div>
                    <input id="name" name="name" type="text" required maxlength="{{ \App\Models\Building::NAME_MAX }}" value="{{ old('name', $building->name) }}" class="login-input"
                        @error('name') aria-invalid="true" aria-describedby="name-error" @enderror>
                    @error('name') <p id="name-error" class="mt-1 text-xs text-red-600">{{ $message }}</p> @enderror
                </div>

                <div>
                    <div class="mb-1.5 flex items-baseline justify-between gap-3">
                        <label for="landmark_name" class="text-xs font-semibold text-text-primary">Landmark name</label>
                        @include('partials.char-counter', ['for' => 'landmark_name', 'max' => \App\Models\Building::LANDMARK_MAX, 'value' => old('landmark_name', $building->landmark_name)])
                    </div>
                    <input id="landmark_name" name="landmark_name" type="text" maxlength="{{ \App\Models\Building::LANDMARK_MAX }}" value="{{ old('landmark_name', $building->landmark_name) }}"
                        placeholder="e.g. the Library" class="login-input" @error('landmark_name') aria-invalid="true" aria-describedby="landmark-error" @enderror>
                    <p class="mt-1 text-xs text-text-muted">The name students hear in walking directions. Include “the” where it reads naturally.</p>
                    @error('landmark_name') <p id="landmark-error" class="mt-1 text-xs text-red-600">{{ $message }}</p> @enderror
                </div>

                <div class="flex flex-wrap items-center gap-3">
                    <button type="submit" class="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-hover">Save</button>
                    <a href="{{ route('admin.buildings.index') }}" class="text-sm font-semibold text-text-muted underline-offset-4 hover:text-primary hover:underline">Cancel</a>
                </div>
            </form>
        </section>

        @include('admin.place-photos', ['place' => $building, 'routeBase' => 'admin.buildings', 'maxPhotos' => $maxPhotos])
    </div>
@endsection
