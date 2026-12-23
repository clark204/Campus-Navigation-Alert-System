{{-- Faculty portal "Emergency alerts" (Portal\AlertController@index), only for faculty and staff the admin trusts:
     the active alert with where it is (js/alert-map.js) and "End alert" (partials/alert-resolve-form), or the kinds of
     emergency to send one for; and the latest alerts with who sent them. Editing an alert's wording stays with the
     admin. Times are campus time. Styles: css/alerts-page.css. --}}
@extends('layout.portal-layout')
@use('App\Enums\AlertType')

@section('title', 'Emergency alerts')
@section('heading', 'Emergency alerts')

@php
    $campusTime = fn ($time) => $time?->timezone('Asia/Manila')->format('M j, Y, g:i A');
    $icon = 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
@endphp

@section('content.portal')
    <div class="flex flex-col gap-6">
        @include('portal.page-title', [
            'title' => 'Emergency alerts',
            'lead' => 'The administrator trusts you to warn everyone on campus. Use it for real emergencies and planned drills.',
        ])

        @error('form')
            <p role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{{ $message }}</p>
        @enderror

        @if ($activeAlert)
            <section aria-labelledby="active-heading" class="overflow-hidden rounded-2xl border-2 border-alarm bg-surface">
                @if ($activeAlert->is_drill)
                    <div class="hazard-tape h-2" aria-hidden="true"></div>
                @endif
                <div class="flex flex-wrap items-center gap-x-4 gap-y-2 bg-alarm px-5 py-4 text-white sm:px-6">
                    <span class="grid size-12 shrink-0 place-items-center rounded-full bg-white text-alarm">
                        <svg class="size-7" viewBox="0 0 24 24" {!! $icon !!}><path d="{{ $activeAlert->type->icon() }}" /></svg>
                    </span>
                    <div class="min-w-0 flex-1">
                        <h2 id="active-heading" class="flex flex-wrap items-center gap-2 text-lg font-semibold">
                            @if ($activeAlert->is_drill)
                                <span class="rounded bg-hazard px-1.5 text-sm font-bold text-stone-900">Drill</span>
                            @endif
                            Active now: {{ $activeAlert->type->label() }}
                            @include('admin.severity-badge', ['level' => $activeAlert->severity])
                        </h2>
                        <p class="mt-0.5 text-sm text-white/90">
                            Sent <time datetime="{{ $activeAlert->sent_at->toIso8601String() }}" data-alert-sent title="{{ $campusTime($activeAlert->sent_at) }}">{{ $activeAlert->sent_at->diffForHumans() }}</time>
                            by {{ $activeAlert->creator?->full_name ?? 'a deleted account' }}
                        </p>
                    </div>
                </div>

                <div class="grid gap-x-8 gap-y-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                    <div class="min-w-0">
                        <p class="text-xl font-semibold">{{ $activeAlert->title }}</p>
                        <p class="mt-1 flex items-center gap-1.5 text-sm font-semibold text-alarm">
                            <svg class="size-4.5 shrink-0" viewBox="0 0 24 24" {!! $icon !!}><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12zm0-9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" /></svg>
                            {{ $activeAlert->locationLabel() }}
                        </p>
                        @if ($activeAlert->hasLocation())
                            <div class="alert-map" data-alert-map data-map-url="{{ route('api.map') }}" aria-hidden="true"
                                data-buildings="{{ json_encode($activeAlert->building_codes ?? []) }}"
                                @if ($activeAlert->hasPin()) data-lng="{{ $activeAlert->longitude }}" data-lat="{{ $activeAlert->latitude }}" data-radius="{{ $activeAlert->danger_radius_m }}" @endif>
                                <svg class="walk-map"></svg>
                            </div>
                        @endif
                        <p class="mt-4">{{ $activeAlert->message }}</p>
                        @if (filled($activeAlert->instructions))
                            <p class="mt-2 font-semibold whitespace-pre-line">{{ $activeAlert->instructions }}</p>
                        @endif
                    </div>
                    @include('partials.alert-resolve-form', ['alert' => $activeAlert, 'action' => route('faculty.alerts.resolve', $activeAlert)])
                </div>
            </section>
        @else
            <section aria-labelledby="ready-heading" class="overflow-hidden rounded-2xl border border-border bg-surface">
                <div class="flex items-center gap-4 border-b border-border p-5 sm:px-7 sm:py-6">
                    <span class="alert-quiet" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5.5 12.5 4.2 4.2L18.5 8" pathLength="1" /></svg>
                    </span>
                    <div class="min-w-0">
                        <h2 id="ready-heading" class="text-lg font-semibold">No alert is active</h2>
                        <p class="text-sm text-text-muted">
                            @if ($last = $recentAlerts->first())
                                The last one was {{ $last->is_drill ? 'a drill, ' : '' }}{{ $last->sent_at->diffForHumans() }}.
                            @else
                                None has been sent yet.
                            @endif
                        </p>
                    </div>
                </div>
                <div class="p-5 sm:p-7">
                    <h3 class="text-lg font-semibold">Is something happening?</h3>
                    <p class="mt-0.5 text-sm text-text-muted">Choose what it is. The next page has the wording ready, and nothing is sent until you confirm.</p>
                    <ul class="alert-kinds">
                        @foreach (AlertType::cases() as $type)
                            <li>
                                <a href="{{ route('faculty.alerts.create', ['type' => $type->value]) }}">
                                    <svg viewBox="0 0 24 24" {!! $icon !!}><path d="{{ $type->icon() }}" /></svg>
                                    {{ $type->label() }}
                                </a>
                            </li>
                        @endforeach
                    </ul>
                    <p class="mt-5 max-w-prose text-sm text-text-muted">Everyone sees your alert within 15 seconds, and subscribed phones get a notification. The administrator sees that you sent it.</p>
                </div>
            </section>
        @endif

        <section aria-labelledby="recent-heading" class="rounded-2xl border border-border bg-surface p-5 sm:p-7">
            <h2 id="recent-heading" class="text-lg font-semibold">Latest alerts</h2>
            @if ($recentAlerts->isEmpty())
                <p class="mt-1 text-sm text-text-muted">Alerts show here after they are sent, with who sent them and how they ended.</p>
            @else
                <ol class="alert-log">
                    @foreach ($recentAlerts as $alert)
                        <li style="--level: {{ $alert->severity->color() }}">
                            <span class="alert-log-icon"><svg viewBox="0 0 24 24" {!! $icon !!}><path d="{{ $alert->type->icon() }}" /></svg></span>
                            <details name="alert-log">
                                <summary>
                                    <span class="min-w-0 flex-1 basis-56">
                                        <span class="flex flex-wrap items-center gap-2 font-semibold wrap-anywhere">
                                            {{ $alert->title }}
                                            @include('admin.severity-badge', ['level' => $alert->severity])
                                            @if ($alert->is_drill)
                                                <span class="rounded bg-hazard/25 px-1.5 py-0.5 text-xs font-semibold text-stone-800">Drill</span>
                                            @endif
                                        </span>
                                        <span class="mt-0.5 block text-sm text-text-muted">{{ $campusTime($alert->sent_at) }}, by {{ $alert->creator?->full_name ?? 'a deleted account' }}</span>
                                    </span>
                                    @if ($alert->isActive())
                                        <span class="shrink-0 rounded-full bg-alarm px-2.5 py-0.5 text-xs font-semibold text-white">Active</span>
                                    @else
                                        <span class="shrink-0 rounded-full bg-safe-tint px-2.5 py-0.5 text-xs font-semibold text-safe">{{ $alert->resolution?->label() ?? 'Resolved' }}</span>
                                    @endif
                                    <svg class="alert-log-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                                </summary>
                                <dl>
                                    <div><dt>Where</dt><dd>{{ $alert->locationLabel() }}</dd></div>
                                    @if (filled($alert->message))
                                        <div><dt>Message</dt><dd>{{ $alert->message }}</dd></div>
                                    @endif
                                    @if ($alert->whatToDo() !== '')
                                        <div><dt>What to do</dt><dd>{{ $alert->whatToDo() }}</dd></div>
                                    @endif
                                    @if ($alert->lastedLabel())
                                        <div><dt>Lasted</dt><dd>{{ $alert->lastedLabel() }}</dd></div>
                                    @endif
                                    @if (filled($alert->resolved_message))
                                        <div><dt>How it ended</dt><dd>{{ $alert->resolved_message }}</dd></div>
                                    @endif
                                </dl>
                            </details>
                        </li>
                    @endforeach
                </ol>
            @endif
        </section>
    </div>
@endsection
