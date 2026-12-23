{{-- Portal home for students, faculty and staff ($role comes from the route: staff use the faculty portal). Everything
     here is real data:
     - Classes: students (StudentDashboardController, their COR or hand-added schedule) and faculty
       (FacultyDashboardController, "My classes" added by hand) get ClassSchedules::home() for portal/day-line and
       portal/coming-up. Staff don't teach ($teaches false): instead of them, a map of the campus beside "Where to?"
       (portal/places-map) and the emergency numbers under it.
     - From view composers in AppServiceProvider: $savedPlaces, $recentPlaces, $offices (office rooms on the map),
       $collegeRooms (the map's IT rooms, for IT college users) and $emergencyContacts. --}}
@extends('layout.portal-layout')
@use('App\Enums\UserRole')

@section('title', 'Home')
@section('heading', 'Home')

@php
    $user = request()->user();
    $college = $user->college?->name;
    // Students and faculty have classes; staff (faculty portal, Staff role) don't.
    $teaches ??= $role === UserRole::Student;
    $scheduleRoute = $role === UserRole::Student ? 'student.schedule' : 'faculty.classes';

    // The app runs on UTC; greet by campus time.
    $hour = now('Asia/Manila')->hour;
    $greeting = $hour < 12 ? 'Good morning' : ($hour < 18 ? 'Good afternoon' : 'Good evening');
@endphp

@section('content.portal')
    <div class="flex flex-col gap-6">
        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
            @include('portal.page-title', [
                'title' => "{$greeting}, {$user->first_name}",
                'lead' => implode(' · ', array_filter([$user->role->label(), $college, $user->school_id])),
            ])
            {{-- One box for emergency alerts: getting them on this device (the switch, only while they are off), and sending
                 them, for the faculty and staff the admin trusts (Admin > Accounts). --}}
            <div class="flex overflow-hidden divide-border rounded-2xl border border-border bg-surface not-has-[>:not([hidden])]:hidden max-sm:w-full max-sm:flex-col max-sm:divide-y sm:divide-x">
                @include('partials.push-switch', ['settingsUrl' => route($role->value.'.settings', ['tab' => 'alerts'])])
                @if (! $user->isAdmin() && $user->canSendAlerts())
                    <a href="{{ route('faculty.alerts.create') }}"
                        class="flex min-h-14 items-center justify-center gap-2 px-5 text-sm font-semibold whitespace-nowrap text-alarm transition hover:bg-alarm hover:text-white focus-visible:-outline-offset-2">
                        <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M12 3 2 20h20zM12 10v4m0 3h.01" />
                        </svg>
                        Send an alert
                    </a>
                @endif
            </div>
        </div>

        @if ($teaches)
            @include('portal.day-line')

            @php($hasSide = $hasClasses || $emergencyContacts->isNotEmpty())
            <div @class(['grid items-start gap-6', 'xl:grid-cols-2' => $hasSide])>
                @if ($hasSide)
                    <div class="grid min-w-0 gap-6">
                        @if ($hasClasses)
                            @include('portal.coming-up')
                        @endif

                        @includeWhen($emergencyContacts->isNotEmpty(), 'portal.emergency-numbers')
                    </div>
                @endif

                @include('portal.places', ['savedPlacesUrl' => route($role->value.'.saved')])
            </div>
        @else
            <div class="places" data-places data-map-url="{{ route('api.map') }}">
                <div class="places-layout">
                    @include('portal.places-map')
                    @include('portal.places', ['savedPlacesUrl' => route($role->value.'.saved'), 'onMap' => true])
                    @includeWhen($emergencyContacts->isNotEmpty(), 'portal.emergency-numbers')
                </div>
            </div>
        @endif
    </div>
@endsection
