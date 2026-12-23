{{-- Admin overview (DashboardController). The numbers come from App\Services\AdminAnalytics, the same as the app's dashboard
     (GET /api/admin/dashboard). From top to bottom: what needs the admin now (an active alert, warnings), the last two weeks
     as a road (admin/overview-road), three cards (admin/overview-checks, -accounts and -places), the newest accounts and
     User activity. Each number is shown once. Days are campus days. Scripts: resources/js/overview.js.
     Live (LiveUpdates): every part with data-live-region updates on its own; the filters and the chosen day are kept. --}}
@extends('layout.admin-layout')
@use('App\Enums\UserRole')
@use('App\Models\LoginActivity')
@use('App\Models\User')

@section('title', 'Overview')
@section('heading', 'Overview')

@php
    // No date: an account inserted straight into the database skips Eloquent's timestamps.
    $joinedAt = function ($time): string {
        if ($time === null) {
            return 'date unknown';
        }
        $time = $time->timezone('Asia/Manila');

        return match (true) {
            $time->isToday() => 'today, '.$time->format('g:i A'),
            $time->isYesterday() => 'yesterday',
            $time->isCurrentYear() => $time->format('M j'),
            default => $time->format('M j, Y'),
        };
    };
    $card = 'rounded-2xl border border-border bg-surface p-5';
@endphp

@section('content.admin')
    <div class="flex flex-col gap-6">
        @if ($activeAlert)
            <div role="alert" class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-alarm px-4 py-3 text-sm text-white">
                <p><strong>{{ $activeAlert->is_drill ? 'Drill alert' : 'Emergency alert' }} active:</strong> {{ $activeAlert->title }}</p>
                <a href="{{ route('admin.alerts.index') }}" class="rounded-lg bg-white px-3 py-1.5 font-semibold text-alarm transition hover:bg-red-50">Manage alert</a>
            </div>
        @endif
        {{-- Only while System status → Background jobs is red (SystemStatus::backgroundJobs; the app's dashboard too). --}}
        @if ($jobsWarning)
            <p role="alert" data-jobs-warning class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <strong>Alert pushes and emails may not be going out.</strong> {{ $jobsWarning }}
                <a href="{{ route('admin.settings', ['tab' => 'system-status']) }}" class="font-semibold underline underline-offset-4">Open System status</a>
            </p>
        @endif
        {{-- Only when the admin should act (AcademicTerm::warning, the app's dashboard card says the same). --}}
        @if ($termWarning && $termWarning['kind'] === 'closed')
            <p role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {{ $termWarning['message'] }}
                <a href="{{ route('admin.settings', ['tab' => 'academic-term']) }}" class="font-semibold underline underline-offset-4">Set the current term</a>
            </p>
        @elseif ($termWarning)
            <p role="status" class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {{ $termWarning['message'] }}
                <a href="{{ route('admin.settings', ['tab' => 'academic-term']) }}" class="font-semibold underline underline-offset-4">Review academic term</a>
            </p>
        @endif

        <div class="flex flex-wrap items-end justify-between gap-4">
            <div id="dash-online" data-live-region>
                @include('portal.page-title', [
                    'title' => 'Campus overview',
                    'lead' => now('Asia/Manila')->format('l, F j').'. '.match ($onlineNow) {
                        0 => 'No one is online right now.',
                        1 => '1 person is online now.',
                        default => number_format($onlineNow).' people are online now.',
                    },
                ])
            </div>
            <div class="flex flex-wrap gap-3 max-sm:w-full max-sm:flex-col">
                <a href="{{ route('navigate') }}" class="btn btn-soft">Open walking directions</a>
                @unless ($activeAlert)
                    <a href="{{ route('admin.alerts.create') }}" class="btn bg-alarm text-white hover:bg-alarm-deep">
                        <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                            stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20zM12 10v4m0 3h.01" /></svg>
                        Send emergency alert
                    </a>
                @endunless
            </div>
        </div>

        <section id="dash-sign-ins" data-live-region aria-labelledby="sign-ins-heading" data-sign-in-road>
            @include('admin.overview-road', ['signIns' => $analytics['sign_ins'], 'newByDay' => $analytics['accounts']['new_by_day']])
        </section>

        <div class="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            <section id="dash-checks" data-live-region aria-labelledby="checks-heading" class="{{ $card }} min-w-0">
                @include('admin.overview-checks', ['alerts' => $analytics['alerts'], 'reach' => $analytics['reach'], 'concerns' => $analytics['concerns']])
            </section>
            <section id="dash-accounts" data-live-region aria-labelledby="accounts-heading" class="{{ $card }} min-w-0">
                @include('admin.overview-accounts', ['accounts' => $analytics['accounts'], 'colleges' => $analytics['colleges']])
            </section>
            <section id="dash-places" data-live-region aria-labelledby="places-heading" class="min-w-0 md:max-xl:col-span-2" data-people-go>
                @include('admin.overview-places', ['places' => $analytics['places'], 'mapCounts' => $mapCounts])
            </section>
        </div>

        <section id="dash-signups" data-live-region data-live-toast="new account|new accounts" aria-labelledby="signups-heading" class="{{ $card }}">
            <h2 id="signups-heading" class="font-semibold">Recent sign-ups</h2>
            @if ($recentSignUps->isEmpty())
                <p class="mt-1.5 text-sm text-text-muted">No one has registered yet</p>
            @else
                <ul class="mt-3 grid divide-border max-xl:divide-y xl:grid-cols-5 xl:divide-x">
                    @foreach ($recentSignUps as $newAccount)
                        <li data-live-key="{{ $newAccount->id }}" class="min-w-0 py-3 text-sm max-xl:last:pb-0 xl:px-4 xl:py-1 xl:first:pl-0 xl:last:pr-0">
                            <p class="truncate font-semibold" title="{{ $newAccount->full_name }}">{{ $newAccount->full_name }}</p>
                            <p class="truncate text-text-muted tabular-nums">{{ $newAccount->school_id ?? $newAccount->email }}</p>
                            @if ($newAccount->college)
                                <p class="truncate text-text-muted" title="{{ $newAccount->college->name }}">{{ $newAccount->college->name }}</p>
                            @endif
                            <p class="mt-1 tabular-nums">{{ $newAccount->role->label() }}, {{ $joinedAt($newAccount->created_at) }}</p>
                        </li>
                    @endforeach
                </ul>
            @endif
        </section>

        {{-- Real data: users.last_seen_at (TrackLastSeen) and login_activities (LoginActivityLogger). Times in campus time. --}}
        @php($campusTime = fn ($time) => $time?->timezone('Asia/Manila')->format('M j, g:i A'))
        <section id="user-activity" aria-labelledby="activity-heading" class="scroll-mt-20 overflow-hidden rounded-2xl border border-border bg-surface">
            <div class="flex flex-wrap items-end justify-between gap-4 px-5 pt-4 pb-4">
                <div>
                    <h2 id="activity-heading" class="font-semibold">User activity</h2>
                    <p class="mt-0.5 text-sm text-text-muted">Who's online and recent sign-ins. Sign-in records are kept {{ LoginActivity::RETENTION_DAYS }} days.</p>
                </div>

                <form method="GET" action="{{ route('admin.dashboard') }}#user-activity" role="search" class="flex flex-wrap items-center gap-2">
                    <label for="activity-role" class="sr-only">Role</label>
                    <select id="activity-role" name="role"
                        class="rounded-lg border border-border bg-bg-light py-2 pr-8 pl-3 text-sm focus:border-secondary focus:bg-white focus:ring-4 focus:ring-secondary/20 focus:outline-none">
                        <option value="">All roles</option>
                        @foreach (UserRole::cases() as $roleOption)
                            <option value="{{ $roleOption->value }}" @selected($activityFilters['role'] === $roleOption)>{{ $roleOption->label() }}</option>
                        @endforeach
                    </select>
                    <label for="activity-search" class="sr-only">Search by name, student ID or email</label>
                    <input id="activity-search" type="search" name="q" value="{{ $activityFilters['q'] }}" maxlength="100"
                        placeholder="Name, student ID or email"
                        class="w-56 rounded-lg border border-border bg-bg-light px-3 py-2 text-sm placeholder:text-text-muted/80 focus:border-secondary focus:bg-white focus:ring-4 focus:ring-secondary/20 focus:outline-none max-sm:flex-1">
                    <button type="submit" class="btn btn-primary min-h-10 rounded-lg px-4">Filter</button>
                    @if ($activityFilters['active'])
                        <a href="{{ route('admin.dashboard') }}#user-activity"
                            class="px-2 py-2 text-sm font-semibold text-primary underline decoration-secondary/60 underline-offset-4 transition hover:decoration-primary">Clear</a>
                    @endif
                </form>
            </div>

            <div id="dash-activity" data-live-region class="flex flex-col divide-y divide-border border-t border-border">
                <div class="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                    <h3 class="text-sm font-semibold">Active now</h3>

                    @if ($onlineUsers->isEmpty())
                        <p class="text-sm text-text-muted">{{ $activityFilters['active'] ? 'No one matching these filters is online.' : 'No one is online right now.' }}</p>
                    @else
                        <p class="text-sm text-text-muted">
                            <span class="font-semibold tabular-nums text-primary">{{ number_format($onlineCount) }}</span>
                            online in the last {{ User::ONLINE_MINUTES }} minutes
                        </p>

                        <ul class="flex flex-wrap gap-2">
                            @foreach ($onlineUsers as $onlineUser)
                                <li class="flex items-center gap-2 rounded-full border border-border py-1 pr-3 pl-1 text-sm">
                                    <span class="relative flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary/20 text-xs font-semibold text-primary" aria-hidden="true">
                                        {{ $onlineUser->initials }}
                                        <span class="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface bg-emerald-500"></span>
                                    </span>
                                    <span class="max-w-56 truncate font-semibold" title="{{ $onlineUser->full_name }}">{{ $onlineUser->full_name }}</span>
                                    <span class="text-xs text-text-muted">
                                        {{ $onlineUser->role->label() }} · {{ $onlineUser->latestLoginActivity?->device ?? 'Unknown device' }} · seen {{ $onlineUser->last_seen_at->diffForHumans() }}
                                    </span>
                                </li>
                            @endforeach
                        </ul>

                        @if ($onlineCount > $onlineUsers->count())
                            <p class="text-xs text-text-muted">and {{ number_format($onlineCount - $onlineUsers->count()) }} more</p>
                        @endif
                    @endif
                </div>

                <div class="min-w-0">
                    <h3 class="px-5 pt-5 pb-3 text-sm font-semibold">Recent sign-ins</h3>
                    @if ($signIns->isEmpty())
                        <p class="px-5 pb-5 text-sm text-text-muted">{{ $activityFilters['active'] ? 'No sign-ins match these filters.' : 'No one has signed in yet.' }}</p>
                    @else
                        <div class="overflow-x-auto border-t border-border">
                            <table class="w-full min-w-3xl text-left text-sm">
                                <thead class="bg-bg-light text-xs text-text-muted">
                                    <tr>
                                        <th scope="col" class="px-5 py-2.5 font-medium">User</th>
                                        <th scope="col" class="px-5 py-2.5 font-medium">Role</th>
                                        <th scope="col" class="px-5 py-2.5 font-medium">Channel</th>
                                        <th scope="col" class="px-5 py-2.5 font-medium">Device</th>
                                        <th scope="col" class="px-5 py-2.5 font-medium">IP address</th>
                                        <th scope="col" class="px-5 py-2.5 font-medium">Signed in</th>
                                        <th scope="col" class="px-5 py-2.5 font-medium">Signed out</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-border">
                                    @foreach ($signIns as $signIn)
                                        <tr data-live-key="{{ $signIn->id }}" class="transition hover:bg-bg-light/60">
                                            <td class="px-5 py-3">
                                                <p class="font-semibold whitespace-nowrap">{{ $signIn->user->full_name }}</p>
                                                <p class="text-xs text-text-muted tabular-nums">{{ $signIn->user->school_id ?? $signIn->user->email }}</p>
                                            </td>
                                            <td class="px-5 py-3">
                                                <span @class([
                                                    'rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                                                    'bg-primary/10 text-primary' => $signIn->user->role === UserRole::Student,
                                                    'bg-secondary/20 text-[#7a5e12]' => $signIn->user->role !== UserRole::Student,
                                                ])>{{ $signIn->user->role->label() }}</span>
                                            </td>
                                            <td class="px-5 py-3 whitespace-nowrap">{{ $signIn->channel->label() }}@if ($signIn->method === App\Enums\LoginMethod::Google) <span class="text-text-muted">· Google</span>@endif</td>
                                            <td class="px-5 py-3">
                                                <p class="whitespace-nowrap">{{ $signIn->device ?? 'Unknown device' }}</p>
                                                <p class="text-xs text-text-muted">{{ $signIn->device_type->label() }}</p>
                                            </td>
                                            <td class="px-5 py-3 text-text-muted tabular-nums">{{ $signIn->ip_address ?? '—' }}</td>
                                            <td class="px-5 py-3 whitespace-nowrap tabular-nums">{{ $campusTime($signIn->logged_in_at) }}</td>
                                            <td class="px-5 py-3 whitespace-nowrap text-text-muted tabular-nums">
                                                @if ($signIn->logged_out_at)
                                                    {{ $campusTime($signIn->logged_out_at) }}
                                                @else
                                                    <span aria-hidden="true">—</span><span class="sr-only">Not signed out</span>
                                                @endif
                                            </td>
                                        </tr>
                                    @endforeach
                                </tbody>
                            </table>
                        </div>

                        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm">
                            <p class="text-text-muted tabular-nums">Showing {{ $signIns->firstItem() }}–{{ $signIns->lastItem() }} of {{ number_format($signIns->total()) }}</p>
                            {{ $signIns->links(data: ['label' => 'Sign-in pages']) }}
                        </div>
                    @endif
                </div>
            </div>
        </section>
    </div>
@endsection
