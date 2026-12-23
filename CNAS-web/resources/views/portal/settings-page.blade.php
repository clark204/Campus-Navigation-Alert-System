{{-- Portal "Settings" (Portal\SettingsController) for students and faculty: the sections listed at the side (a row of icons
     on a phone) and the open one beside them. The server opens $activeTab (?tab=, Profile by default) and hides the other
     panels; resources/js/settings-tabs.js (shared with the admin settings) switches without a reload. What moves is in
     css/settings.css and js/settings-live.js. Account forms save
     on their own, with their own message (admin/settings-message) and error bags (shared AccountController). --}}
@extends('layout.portal-layout')
@use('App\Enums\AlertSeverity')
@use('App\Enums\UserRole')
@use('Illuminate\Support\Str')

@section('title', 'Settings')
@section('heading', 'Settings')

@php
    $label = 'mb-1.5 block text-xs font-semibold text-text-primary';
    $fieldError = 'mt-1 text-xs text-red-600';
    $primaryButton = 'rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60';
    $portal = $role->value;

    $fullName = implode(' ', array_filter([$user->first_name, $user->middle_name, $user->last_name]));
    $details = array_filter([
        'Full name' => $fullName,
        'School ID' => $user->school_id,
        'Program' => $user->program?->name,
        'College' => $user->program?->college?->name,
        'Email' => $user->email,
        'Account created' => $user->created_at?->timezone('Asia/Manila')->format('F j, Y'),
    ]);

    // Tab id => icon (24×24 stroke path) and what is inside, shown under the name where there is room.
    $tabInfo = [
        'profile' => ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0', 'Your name, ID and program'],
        'my-account' => ['M6 11h12a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 6 11zM8 11V8a4 4 0 0 1 8 0v3', 'Email and password'],
        'alerts' => ['M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2.2 2.2 0 0 0 4 0', 'Emergency notifications'],
        'navigation' => ['M20.5 3.5 3.5 10.5l7 3 3 7z', 'Voice and saved photos'],
        'get-the-app' => ['M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM10.5 18h3', 'TCC NAV for Android'],
    ];
    $passwords = [
        ['current_password', 'Current password', 'current-password', []],
        ['password', 'New password', 'new-password', ['length' => 'At least 8 characters', 'letter' => 'A letter', 'number' => 'A number']],
        ['password_confirmation', 'New password again', 'new-password', ['match' => 'Both are the same']],
    ];
@endphp

@section('content.portal')
    <div data-settings-live class="@container/settings flex flex-col gap-6">
        @include('portal.page-title', [
            'title' => 'Settings',
            'lead' => 'Your profile, how you sign in, and emergency alerts and directions on this device.',
        ])

        <div class="grid gap-5 @4xl:grid-cols-[15rem_minmax(0,1fr)] @4xl:items-start @4xl:gap-6">
            {{-- Plain links without JavaScript (?tab= opens the tab); with it, tabs switch in place (settings-tabs.js). --}}
            <div role="tablist" aria-label="Settings" data-settings-tabs
                class="settings-tabs relative grid auto-cols-fr grid-flow-col gap-1 rounded-2xl border border-border bg-surface p-1.5 @4xl:sticky @4xl:top-22 @4xl:grid-flow-row @4xl:p-2">
                @foreach ($tabs as $id => $name)
                    <a id="tab-{{ $id }}" role="tab" href="{{ route("{$portal}.settings", ['tab' => $id]) }}" aria-controls="{{ $id }}"
                        aria-selected="{{ $id === $activeTab ? 'true' : 'false' }}"
                        class="relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1.5 text-center text-text-muted transition-colors duration-300 focus-visible:outline-offset-0 aria-[selected=false]:hover:bg-bg-light aria-[selected=false]:hover:text-primary @2xl:min-h-12 @2xl:flex-row @2xl:gap-2 @4xl:min-h-16 @4xl:justify-start @4xl:gap-3 @4xl:px-3.5 @4xl:text-left">
                        <svg class="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{ $tabInfo[$id][0] }}" /></svg>
                        <span class="min-w-0">
                            <span data-tab-label class="block text-[0.6875rem] leading-tight font-semibold @md:text-sm">{{ $name }}</span>
                            <span class="settings-tab-hint hidden text-xs transition-colors duration-300 @4xl:block">{{ $tabInfo[$id][1] }}</span>
                        </span>
                        <span data-tab-dirty hidden class="absolute top-2 right-2 size-2 rounded-full bg-secondary"><span class="sr-only">(unsaved changes)</span></span>
                    </a>
                @endforeach
            </div>

            <div data-settings-panels class="settings-panels @container min-w-0">
                {{-- 1. Profile (read-only: it comes from the COR, or from the administrator for faculty and staff) --}}
                <section id="profile" role="tabpanel" aria-labelledby="tab-profile" @if ($activeTab !== 'profile') hidden @endif>
                    <div class="grid gap-5 @3xl:grid-cols-[19rem_minmax(0,1fr)]">
                        {{-- Laid out like a school ID on its lanyard: it drops in, leans toward the pointer and can be swung
                             (js/settings-live.js). The same facts are in the list beside it, so readers skip the small print here. --}}
                        <div class="badge" data-badge>
                            <span class="badge-peg" aria-hidden="true"></span>
                            <div class="badge-swing" data-badge-swing>
                                <span class="badge-strap" aria-hidden="true"></span>
                                <span class="badge-clip" aria-hidden="true"></span>
                                <div class="badge-card" data-badge-card>
                                    <img src="{{ asset('logo/tcc-seal.png') }}" alt="" width="360" height="360" class="absolute -right-16 -bottom-16 -z-10 size-64 opacity-10">
                                    <p class="flex items-center justify-center gap-2 text-sm font-medium text-white/85" aria-hidden="true">
                                        <img src="{{ asset('logo/tcc-seal.png') }}" alt="" width="360" height="360" class="size-8">
                                        Tagoloan Community College
                                    </p>
                                    <div>
                                        <span class="mx-auto mb-4 grid size-24 place-items-center rounded-full bg-secondary text-3xl font-semibold text-primary-hover ring-4 ring-white/15" aria-hidden="true">{{ $user->initials }}</span>
                                        <h2 class="text-xl leading-snug font-semibold wrap-anywhere">{{ $user->full_name }}</h2>
                                        <p class="mt-0.5 text-sm text-white/80">{{ $user->role->label() }}@if ($user->program_code), {{ $user->program_code }}@endif</p>
                                    </div>
                                    @if ($user->school_id)
                                        <p class="text-xl font-semibold text-[#E3BC4E] tabular-nums" aria-hidden="true">{{ $user->school_id }}</p>
                                    @endif
                                </div>
                            </div>
                        </div>

                        <div class="flex flex-col rounded-2xl border border-border bg-surface">
                            <dl class="settings-rows divide-y divide-border">
                                @foreach ($details as $term => $detail)
                                    <div style="--row: {{ $loop->index }}" class="grid gap-x-4 gap-y-0.5 px-5 py-3 @md:grid-cols-[8.5rem_minmax(0,1fr)] @md:items-baseline">
                                        <dt class="text-sm text-text-muted">{{ $term }}</dt>
                                        <dd @class(['text-sm font-semibold wrap-anywhere', 'tabular-nums' => $term === 'School ID', 'flex flex-wrap items-baseline justify-between gap-x-4' => $term === 'Email'])>
                                            {{ $detail }}
                                            @if ($term === 'Email')
                                                <a href="{{ route("{$portal}.settings", ['tab' => 'my-account']) }}" class="-my-3 inline-flex min-h-11 items-center text-primary underline decoration-secondary decoration-2 underline-offset-4 hover:decoration-primary">Change<span class="sr-only"> email</span></a>
                                            @endif
                                        </dd>
                                    </div>
                                @endforeach
                            </dl>
                            <div class="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-b-2xl border-t border-border bg-bg-light px-5 py-4">
                                <p class="max-w-sm flex-1 basis-60 text-sm text-text-muted">
                                    {{ $user->role === UserRole::Student ? 'Your name, school ID and program come from your COR.' : 'The administrator set up your name and ID.' }}
                                    Something wrong?
                                </p>
                                <a href="{{ route("{$portal}.help", ['topic' => 'account']) }}"
                                    class="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-primary transition hover:border-secondary hover:bg-secondary/10">
                                    Tell the administrator
                                </a>
                            </div>
                        </div>
                    </div>
                </section>

                {{-- 2. Account: how you sign in (email, Google) and the password beside it --}}
                <section id="my-account" role="tabpanel" aria-labelledby="tab-my-account" @if ($activeTab !== 'my-account') hidden @endif>
                    @include('admin.settings-message', ['section' => 'account', 'class' => 'mb-5'])
                    <div class="grid gap-5 @3xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @3xl:items-start">
                        <div class="overflow-hidden rounded-2xl border border-border bg-surface">
                            <div class="px-5 pt-5">
                                <h2 id="my-account-heading" class="font-semibold">How you sign in</h2>
                                <p class="mt-1 text-sm text-text-muted">For the website and the mobile app.</p>
                            </div>
                            @include('partials.account-email-form', ['routes' => "{$portal}.settings.account"])
                            @include('partials.account-google')
                        </div>

                        <form method="POST" action="{{ route("{$portal}.settings.account.password") }}" novalidate data-submit-once data-password-form aria-labelledby="password-heading" class="grid gap-4 rounded-2xl border border-border bg-surface p-5">
                            @csrf
                            @method('PUT')
                            <div>
                                <h2 id="password-heading" class="font-semibold">Password</h2>
                                <p class="mt-1 text-sm text-text-muted">Changing it signs you out on every other browser and in the mobile app. This browser stays signed in.</p>
                            </div>
                            @foreach ($passwords as [$field, $name, $autocomplete, $rules])
                                @php
                                    $error = $errors->getBag('accountPassword')->first($field);
                                    $describedBy = implode(' ', array_filter([$rules ? "{$field}-hint" : null, $error ? "{$field}-error" : null]));
                                @endphp
                                <div>
                                    <label for="{{ $field }}" class="{{ $label }}">{{ $name }}</label>
                                    {{-- Above the field, so a phone's keyboard doesn't cover them. Each ticks off while typing (js/settings-live.js). --}}
                                    @if ($rules)
                                        <ul id="{{ $field }}-hint" class="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                                            @foreach ($rules as $rule => $text)
                                                <li class="password-rule" data-rule="{{ $rule }}">
                                                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.5 12.5 3 3 6-6.5" pathLength="1" /></svg>
                                                    {{ $text }}<span class="sr-only" data-rule-done hidden>, done</span>
                                                </li>
                                            @endforeach
                                        </ul>
                                    @endif
                                    <div class="relative">
                                        <input id="{{ $field }}" name="{{ $field }}" type="password" required autocomplete="{{ $autocomplete }}" class="login-input pr-12"
                                            @if ($describedBy) aria-describedby="{{ $describedBy }}" @endif @if ($error) aria-invalid="true" @endif>
                                        <button type="button" data-password-toggle aria-controls="{{ $field }}" aria-label="Show password"
                                            class="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-text-muted transition hover:text-primary focus-visible:-outline-offset-4">
                                            <svg data-icon-show class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
                                            <svg data-icon-hide class="hidden size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
                                        </button>
                                    </div>
                                    @if ($error) <p id="{{ $field }}-error" class="{{ $fieldError }}">{{ $error }}</p> @endif
                                </div>
                            @endforeach
                            <div>
                                <button type="submit" data-loading-text="Changing…" class="{{ $primaryButton }} inline-flex min-h-11 items-center gap-2">
                                    <span data-submit-spinner hidden class="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white motion-reduce:animate-none" aria-hidden="true"></span>
                                    <span data-submit-label>Change password</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </section>

                {{-- 3. Alerts: push on this device, and what each level does --}}
                <section id="alerts" role="tabpanel" aria-labelledby="tab-alerts" @if ($activeTab !== 'alerts') hidden @endif>
                    <div class="flex flex-col gap-5">
                        @include('partials.push-alerts', ['variant' => 'card'])

                        <noscript>
                            <p class="rounded-2xl border border-border bg-surface p-5 text-sm text-text-muted">Turn on JavaScript to turn emergency alerts on or off for this device.</p>
                        </noscript>

                        <div class="overflow-hidden rounded-2xl border border-border bg-surface">
                            <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-5">
                                <div class="min-w-0 flex-1 basis-72">
                                    <h2 class="font-semibold">What each alert means</h2>
                                    <p class="mt-1 text-sm text-text-muted">The administrator picks a level for every alert. While TCC NAV is open you get all of these, even with notifications off.</p>
                                </div>
                                <button type="button" data-demo-replay hidden
                                    class="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface pr-4 pl-3 text-sm font-semibold text-primary transition hover:border-secondary hover:bg-secondary/10">
                                    <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5" /></svg>
                                    Play again
                                </button>
                            </div>
                            <ul data-demos class="mt-4 grid divide-y divide-border border-t border-border @3xl:grid-cols-3 @3xl:divide-x @3xl:divide-y-0">
                                @foreach (AlertSeverity::cases() as $level)
                                    <li class="flex gap-4 p-5 @3xl:flex-col" style="--level: {{ $level->color() }}; --level-ink: {{ $level === AlertSeverity::Advisory ? '#3b2f00' : '#fff' }}">
                                        @include('portal.alert-demo', ['at' => 0.3 + $loop->index * 0.8])
                                        <div class="min-w-0">
                                            <h3 class="font-semibold">{{ $level->label() }}</h3>
                                            <p class="text-sm">{{ $level->description() }}</p>
                                            <p class="mt-1.5 text-sm text-text-muted">You get {{ Str::lcfirst(Str::after($level->studentsGet(), 'Students get: ')) }}</p>
                                        </div>
                                    </li>
                                @endforeach
                            </ul>
                        </div>
                    </div>
                </section>

                {{-- 4. Navigation: spoken directions and street view photos saved on this browser (partials/voice-directions,
                     partials/street-view-offline) --}}
                <section id="navigation" role="tabpanel" aria-labelledby="tab-navigation" @if ($activeTab !== 'navigation') hidden @endif>
                    <div class="grid gap-5 @3xl:grid-cols-2 @3xl:items-start">
                        @include('partials.voice-directions', ['variant' => 'card'])
                        @include('partials.street-view-offline')
                        <noscript>
                            <p class="rounded-2xl border border-border bg-surface p-5 text-sm text-text-muted">Turn on JavaScript to use voice directions and save street view photos on this device.</p>
                        </noscript>
                    </div>
                </section>

                {{-- 5. Get the app: only while the admin's "Get the TCC NAV app" is on with a link (Portal\SettingsController::APP_TAB). --}}
                @if (array_key_exists('get-the-app', $tabs))
                    <section id="get-the-app" role="tabpanel" aria-labelledby="tab-get-the-app" @if ($activeTab !== 'get-the-app') hidden @endif>
                        @include('partials.app-download-card')
                    </section>
                @endif
            </div>
        </div>
    </div>
@endsection
