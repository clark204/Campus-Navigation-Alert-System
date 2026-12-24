{{-- One alert's report, opened from the past alerts (AlertController::show): how it ended and who answered, what happened
     minute by minute, the full wording, and the phone with what people saw. In an emergency with calls for help also
     every request with where the person was and who helped (a still map, resources/js/alerts/help-map.js). Safety answers
     and help locations are deleted 30 days after the alert ends ($pruned). Look: resources/css/alert-report.css. --}}
@extends('layout.admin-layout')
@use('App\Enums\AlertLogAction')
@use('App\Enums\AlertResolution')
@use('App\Models\SafetyCheck')

@php
    $breadcrumbs = [['label' => $alert->title]];
    $campus = fn ($time, string $format) => $time->copy()->timezone('Asia/Manila')->format($format);
    $sentDay = $campus($alert->sent_at, 'l, F j, Y');
    $outcome = $alert->resolution?->label() ?? 'Ended';
    // Sending and ending come from the alert itself; the log has what was done in between.
    $between = $alert->logs->reject(fn ($log) => in_array($log->action, [AlertLogAction::Sent, AlertLogAction::Resolved], true));
    $answers = $safety ? array_filter([
        ['safe', $safety['safe'], 'safe'],
        ['help', $safety['need_help'], 'needed help'],
        ['none', $safety['not_answered'], 'did not answer'],
    ], fn (array $answer) => $answer[1] > 0 || $answer[0] === 'safe') : [];
@endphp

@section('title', $alert->title.' · Alert report')
@section('heading', 'Emergency alerts')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        <div class="flex min-w-0 items-center gap-4">
            <span class="alert-log-icon alert-report-sign" style="--level: {{ $alert->severity->color() }}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{ $alert->type->icon() }}" /></svg></span>
            <div class="min-w-0">
                <h1 class="text-2xl font-semibold tracking-tight text-primary wrap-anywhere sm:text-3xl">{{ $alert->title }}</h1>
                <p class="mt-1 text-sm text-text-muted wrap-anywhere">
                    {{ $alert->type->label() }} {{ $alert->is_drill ? 'drill' : 'alert' }}, {{ mb_strtolower($alert->severity->label()) }} level.
                    {{ $alert->locationLabel() }}@if ($alert->danger_radius_m), {{ $alert->danger_radius_m }} m danger zone @endif
                </p>
            </div>
        </div>

        <div class="alert-report">
            <div class="alert-report-text">
                <dl class="alert-facts">
                    <div>
                        <dt>Outcome</dt>
                        @if ($alert->isActive())
                            <dd @class(['text-alarm' => $alert->isEmergency()])>Active now</dd>
                            <dd><a href="{{ route('admin.alerts.index') }}#active-alert" class="font-semibold text-primary underline underline-offset-2">Manage it</a></dd>
                        @else
                            <dd @class(['text-safe' => $alert->resolution === AlertResolution::AllClear])>{{ $outcome }}</dd>
                        @endif
                    </div>
                    <div>
                        <dt>Lasted</dt>
                        <dd>{{ $alert->lastedLabel() ?? 'Still going' }}</dd>
                    </div>
                    <div class="alert-answers">
                        <dt>Answers</dt>
                        @if ($safety)
                            @if ($safety['total'] > 0)
                                <dd class="alert-bar" aria-hidden="true">
                                    @foreach ($answers as [$key, $count])
                                        @if ($count > 0) <span data-answer="{{ $key }}" style="flex-grow: {{ $count }}"></span> @endif
                                    @endforeach
                                </dd>
                            @endif
                            <dd class="alert-bar-words">
                                @foreach ($answers as [$key, $count, $words])
                                    <span data-answer="{{ $key }}">{{ number_format($count) }} {{ $words }}</span>
                                @endforeach
                            </dd>
                            @if ($helpRequests->isEmpty()) <dd>No one asked for help.</dd> @endif
                        @elseif ($pruned && $alert->isEmergency())
                            <dd>Deleted. Answers are kept for {{ SafetyCheck::RETENTION_DAYS }} days after an alert ends.</dd>
                        @else
                            <dd>Not asked. Only an emergency asks “I’m safe”.</dd>
                        @endif
                    </div>
                </dl>

                <div class="alert-report-parts">
                    <section aria-labelledby="story-heading">
                        <h2 id="story-heading">What happened</h2>
                        <p class="text-sm text-text-muted">{{ $sentDay }}</p>
                        <ol class="alert-story">
                            <li>
                                <time datetime="{{ $alert->sent_at->toIso8601String() }}">{{ $campus($alert->sent_at, 'g:i A') }}</time>
                                <div><p>Sent to everyone</p><p>by {{ $alert->creator?->full_name ?? 'a deleted account' }}</p></div>
                            </li>
                            @foreach ($between as $log)
                                <li>
                                    <time datetime="{{ $log->created_at->toIso8601String() }}">{{ $campus($log->created_at, 'g:i A') }}</time>
                                    <div><p>{{ $log->action->describe($log->detail) }}</p><p>by {{ $log->user?->full_name ?? 'a deleted account' }}</p></div>
                                </li>
                            @endforeach
                            @if ($alert->resolved_at)
                                <li data-end="{{ $alert->resolution?->value }}">
                                    <time datetime="{{ $alert->resolved_at->toIso8601String() }}">{{ $campus($alert->resolved_at, 'g:i A') }}@if ($campus($alert->resolved_at, 'l, F j, Y') !== $sentDay) <span>{{ $campus($alert->resolved_at, 'M j') }}</span> @endif</time>
                                    <div>
                                        <p>Ended: {{ $outcome }}</p>
                                        <p>by {{ $alert->resolver?->full_name ?? 'a deleted account' }}</p>
                                        @if ($alert->resolved_message) <blockquote>{{ $alert->resolved_message }}</blockquote> @endif
                                    </div>
                                </li>
                            @endif
                        </ol>
                    </section>

                    <section aria-labelledby="wording-heading">
                        <h2 id="wording-heading">Full wording</h2>
                        <div class="alert-report-words">
                            @if (filled($alert->whatToDo()))
                                <h3>What to do now</h3><p>{{ $alert->whatToDo() }}</p>
                            @endif
                            <h3>What is happening</h3><p>{{ $alert->message }}</p>
                            @if (filled($alert->instructions))
                                <h3>More instructions</h3><p>{{ $alert->instructions }}</p>
                            @endif
                        </div>
                    </section>

                </div>

                {{-- The calls for help have their own map, with the place on it. --}}
                @if ($alert->hasLocation() && $helpRequests->isEmpty())
                    <section aria-labelledby="place-heading" class="alert-report-place">
                        <h2 id="place-heading">{{ $alert->isActive() ? 'Where it is' : 'Where it was' }}</h2>
                        <div class="alert-map" data-alert-map data-map-url="{{ route('api.map') }}" role="region" aria-label="Where the alert is on the campus map"
                            data-buildings="{{ json_encode($alert->building_codes ?? []) }}"
                            @if ($alert->hasPin()) data-lng="{{ $alert->longitude }}" data-lat="{{ $alert->latitude }}" data-radius="{{ $alert->danger_radius_m }}" @endif></div>
                    </section>
                @endif
            </div>

            <div class="alert-report-phone">
                @include('admin.alert-phone-preview', [
                    'type' => $alert->type, 'severity' => $alert->severity, 'drill' => $alert->is_drill, 'location' => $alert->locationLabel(),
                    'title' => $alert->title, 'whatToDo' => $alert->whatToDo(), 'caption' => $alert->isActive() ? 'What people see' : 'What people saw',
                ])
            </div>
        </div>

        @if ($helpRequests->isNotEmpty())
            @include('admin.alert-help-workspace', ['alert' => $alert, 'helpRequests' => $helpRequests, 'live' => false])
        @endif
    </div>
@endsection
