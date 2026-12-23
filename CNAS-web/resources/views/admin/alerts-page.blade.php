{{-- Admin > Emergency alerts. Nothing active: the kinds of emergency to send one for (admin/alert-ready). One active:
     what was sent and where, how to end it, and who is safe (live), then in an emergency the help requests. Under it
     always the past alerts (admin/alert-history). Look: resources/css/alerts-page.css. --}}
@extends('layout.admin-layout')

@php
    $campusTime = fn ($time) => $time?->timezone('Asia/Manila')->format('M j, Y, g:i A');
@endphp

@section('title', 'Emergency alerts')
@section('heading', 'Emergency alerts')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        @include('portal.page-title', [
            'title' => 'Emergency alerts',
            'lead' => $activeAlert ? 'End the active alert before sending another.' : null,
        ])

        @error('form')
            <p role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{{ $message }}</p>
        @enderror

        @if ($activeAlert)
            <section id="active-alert" aria-labelledby="active-heading" class="scroll-mt-24 overflow-hidden rounded-2xl border border-border bg-surface">
                @if ($activeAlert->is_drill)
                    <div class="hazard-tape h-2" aria-hidden="true"></div>
                @endif
                <div class="alert-head" data-level="{{ $activeAlert->severity->value }}">
                    <span class="grid size-12 shrink-0 place-items-center rounded-full bg-white">
                        <svg class="size-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{ $activeAlert->type->icon() }}" /></svg>
                    </span>
                    <div class="min-w-0 flex-1 basis-56">
                        <h2 id="active-heading" class="flex flex-wrap items-center gap-2 text-lg font-semibold">
                            Active now: {{ $activeAlert->type->label() }}
                            @include('admin.severity-badge', ['level' => $activeAlert->severity])
                            @if ($activeAlert->is_drill)
                                <span class="rounded bg-hazard px-1.5 text-sm font-bold text-stone-900">Drill</span>
                            @endif
                        </h2>
                        <p class="mt-0.5 text-sm">
                            Sent <time datetime="{{ $activeAlert->sent_at->toIso8601String() }}" data-alert-sent>{{ $activeAlert->sent_at->diffForHumans() }}</time>
                            by {{ $activeAlert->creator?->full_name ?? 'a deleted account' }}, {{ $campusTime($activeAlert->sent_at) }}
                        </p>
                    </div>
                    <a href="{{ route('admin.alerts.edit', $activeAlert) }}" class="btn btn-soft">Edit wording</a>
                </div>
                <div class="grid min-w-0 gap-x-8 gap-y-6 p-5 sm:p-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
                    <div class="min-w-0">
                        <h3 class="text-xl font-semibold wrap-anywhere">{{ $activeAlert->title }}</h3>
                        <p class="mt-1 text-sm font-semibold wrap-anywhere">
                            {{ $activeAlert->locationLabel() }}
                            @if ($activeAlert->danger_radius_m)
                                <span class="font-normal text-text-muted">({{ $activeAlert->danger_radius_m }} m danger zone)</span>
                            @endif
                        </p>
                        {{-- In an emergency the help requests' map has the place already. --}}
                        @if ($activeAlert->hasLocation() && ! $activeAlert->isEmergency())
                            <div class="alert-map" data-alert-map data-map-url="{{ route('api.map') }}" aria-hidden="true"
                                data-buildings="{{ json_encode($activeAlert->building_codes ?? []) }}"
                                @if ($activeAlert->hasPin()) data-lng="{{ $activeAlert->longitude }}" data-lat="{{ $activeAlert->latitude }}" data-radius="{{ $activeAlert->danger_radius_m }}" @endif>
                                <svg class="walk-map"></svg>
                            </div>
                        @endif
                        <div class="mt-4 max-w-prose space-y-4 text-sm leading-relaxed">
                            @if (filled($activeAlert->what_to_do))
                                <div><h4 class="font-semibold">What to do now</h4><p class="whitespace-pre-line wrap-anywhere">{{ $activeAlert->what_to_do }}</p></div>
                            @endif
                            <div><h4 class="font-semibold">Message</h4><p class="whitespace-pre-line wrap-anywhere">{{ $activeAlert->message }}</p></div>
                            @if (filled($activeAlert->instructions))
                                <div><h4 class="font-semibold">Instructions</h4><p class="whitespace-pre-line wrap-anywhere">{{ $activeAlert->instructions }}</p></div>
                            @endif
                        </div>
                    </div>

                    {{-- Read after what was sent; on wide screens it goes under both columns. --}}
                    <section id="safety" aria-labelledby="safety-heading" aria-live="polite" data-safety-live="{{ route('admin.alerts.safety', array_filter(['alert' => $activeAlert, 'college' => $safetyCollege])) }}" class="min-w-0 scroll-mt-24 rounded-xl border border-safe/20 bg-safe-tint/50 p-4 xl:col-span-2 xl:row-start-2 [&_.max-h-64>li]:flex-wrap [&_.max-h-64>li>span]:min-w-0 [&_.max-h-64>li>span]:max-w-full [&_.max-h-64>li>span]:wrap-anywhere">
                        @include('admin.alert-safety-panel', ['alert' => $activeAlert])
                    </section>

                    <div class="min-w-0 border-t border-border pt-5 xl:col-start-2 xl:row-start-1 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-8">
                        <h3 class="mb-4 text-lg font-semibold">End alert</h3>
                        @include('partials.alert-resolve-form', ['alert' => $activeAlert, 'action' => route('admin.alerts.resolve', $activeAlert)])
                    </div>
                </div>
            </section>
        @else
            @include('admin.alert-ready')
        @endif

        {{-- Only an emergency asks "I'm safe" / "I need help". --}}
        @if ($activeAlert?->isEmergency())
            @include('admin.alert-help-workspace', ['alert' => $activeAlert, 'helpRequests' => $helpRequests, 'live' => true])
        @endif

        @include('admin.alert-history')
    </div>
@endsection
