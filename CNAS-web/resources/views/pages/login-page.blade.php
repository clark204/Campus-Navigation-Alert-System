@extends('layout.index-layout')
@use('App\Services\LoginService')
@use('App\Services\Google\GoogleSignIn')

@php
    // Wrong credentials: one generic message under the password, and both fields marked invalid.
    $credentialsFailed = $errors->first('password') === LoginService::FAILED_MESSAGE;
    $loginErrorId = $errors->has('login') ? 'login-error' : ($credentialsFailed ? 'password-error' : null);
@endphp

@section('title', 'TCC NAV · Sign in')

@section('content.index')
    {{-- Fills the viewport below the h-18 (4.5rem) header. --}}
    <section class="relative isolate flex min-h-[calc(100svh-4.5rem)] flex-col overflow-hidden">
        <img src="{{ asset('images/background.png') }}" alt="" fetchpriority="high"
            class="absolute inset-0 -z-20 h-full w-full object-cover object-center">
        <div class="absolute inset-0 -z-10 bg-linear-to-r from-primary-hover/95 via-primary/90 to-primary-hover/80"></div>

        <div class="mx-auto w-full max-w-7xl px-5 pt-6 sm:px-8 lg:px-12">
            @include('partials.breadcrumbs', ['items' => [
                ['label' => 'Home', 'url' => route('landing')],
                ['label' => 'Sign in'],
            ]])
        </div>

        <div class="mx-auto grid w-full max-w-7xl flex-1 items-center gap-10 px-5 py-10 sm:px-8 sm:py-12 lg:grid-cols-[1fr_minmax(0,28rem)] lg:gap-16 lg:px-12 lg:py-14">
            <div class="h-full py-24 max-w-xl text-white max-lg:hidden">
                <p class="mb-6 flex items-center gap-3 text-[10px] font-semibold tracking-[.22em] text-[#ead59c]">
                    <span class="h-px w-9 bg-secondary"></span> ONE ACCOUNT. EVERY CORNER OF CAMPUS.
                </p>
                <h1 class="text-5xl leading-[1.07] font-semibold tracking-[-.045em] lg:text-6xl">
                    Welcome back<br><span class="text-[#dfbc59]">to TCC.</span>
                </h1>
                <p class="mt-6 mb-9 max-w-md text-base leading-7 text-white/75">
                    Sign in to manage your campus experience.
                </p>
            </div>

            <div class="w-full rounded-3xl bg-surface p-7 shadow-2xl sm:p-9 max-lg:mx-auto max-lg:max-w-md">
                <p class="text-[10px] font-bold tracking-[.2em] text-secondary-hover">TCC NAV ACCOUNT</p>
                <h2 class="mt-2 text-2xl font-semibold tracking-tight text-text-primary">Sign in</h2>
                <p class="mt-2 text-sm text-text-muted">Use your school ID number or email address.</p>

                <form method="POST" action="{{ route('login.store') }}" class="mt-8 space-y-5" novalidate data-clear-errors data-submit-once>
                    @csrf

                    <div>
                        <label for="login" class="mb-2 block text-xs font-semibold text-text-primary">ID number or email</label>
                        <input id="login" name="login" type="text" autocomplete="username" autocapitalize="none"
                            spellcheck="false" required placeholder="e.g. 20240001 or example@gmail.com"
                            value="{{ old('login') }}" class="login-input"
                            @if ($loginErrorId) aria-invalid="true" aria-describedby="{{ $loginErrorId }}" @endif>
                        @error('login')
                            <p id="login-error" data-error-for="login" class="mt-1 text-xs text-red-600">
                                {{-- Too many tries: the wait counts down live (resources/js/retry-countdown.js). --}}
                                @if (session('throttle.key') === 'login')
                                    {{ session('throttle.message') }}
                                    <span data-retry-countdown="{{ session('throttle.seconds') }}">Please try again in {{ session('throttle.seconds') }} seconds.</span>
                                @else
                                    {{ $message }}
                                @endif
                            </p>
                        @enderror
                    </div>

                    <div>
                        <div class="mb-2 flex items-center justify-between">
                            <label for="password" class="text-xs font-semibold text-text-primary">Password</label>
                            <a href="{{ route('password.request') }}" class="text-xs font-semibold text-primary underline-offset-4 hover:underline">Forgot password?</a>
                        </div>
                        <div class="relative">
                            <input id="password" name="password" type="password" autocomplete="current-password" required
                                placeholder="Enter your password" class="login-input pr-12"
                                @error('password') aria-invalid="true" aria-describedby="password-error" @enderror>
                            <button type="button" data-password-toggle aria-controls="password" aria-label="Show password"
                                class="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-text-muted transition hover:text-primary">
                                <svg data-icon-show class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                                    <circle cx="12" cy="12" r="3" />
                                </svg>
                                <svg data-icon-hide class="hidden size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                                    <path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                                </svg>
                            </button>
                        </div>
                        @error('password')
                            <p id="password-error" data-error-for="{{ $credentialsFailed ? 'login password' : 'password' }}"
                                class="mt-1 text-xs text-red-600">{{ $message }}</p>
                        @enderror
                    </div>

                    <label class="flex w-fit items-center gap-2.5 text-xs text-text-muted">
                        <input type="checkbox" name="remember" value="1" @checked(old('remember')) class="size-4 rounded accent-primary">
                        Keep me signed in
                    </label>

                    {{-- data-submit-once shows the spinner and "Signing in…" while the request runs. --}}
                    <button type="submit" data-loading-text="Signing in…"
                        class="flex w-full items-center justify-center gap-2.5 rounded-xl bg-primary px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-primary-hover disabled:cursor-wait disabled:bg-primary-hover">
                        <span data-submit-spinner hidden class="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white motion-reduce:animate-none" aria-hidden="true"></span>
                        <span data-submit-label>Sign in</span>
                    </button>
                </form>

                {{-- "Continue with Google": existing accounts only, never a new one (Auth\GoogleController). Its errors
                     (cancelled, no account) come back as a toast. Hidden until GOOGLE_* is set in .env. --}}
                @if (GoogleSignIn::enabledOnWeb())
                    <div class="my-5 flex items-center gap-3 text-xs text-text-muted" role="presentation">
                        <span class="h-px flex-1 bg-border"></span>
                        or
                        <span class="h-px flex-1 bg-border"></span>
                    </div>

                    <a href="{{ route('google.redirect') }}" class="google-button w-full rounded-xl px-6 py-3.5 text-sm">
                        @include('partials.google-logo', ['class' => 'size-5'])
                        Continue with Google
                    </a>
                @endif

                <p class="mt-5 text-center text-xs text-text-muted">
                    Don't have an account?
                    <a href="{{ route('register') }}" class="font-semibold text-primary underline-offset-4 hover:underline">Create one</a>
                </p>

                <p class="mt-6 border-t border-border pt-5 text-center text-xs text-text-muted">
                    Just looking for directions?
                    <a href="{{ route('landing') }}" class="font-semibold text-primary underline-offset-4 hover:underline">Explore the campus without signing in</a>
                </p>
            </div>
        </div>
    </section>
@endsection
