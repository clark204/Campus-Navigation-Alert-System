{{-- Admin "Create account" (Admin\AccountController@create). Faculty and staff can't register themselves (registration
     needs a student COR), so the admin makes their accounts here; a student only when they can't register.
     resources/js/accounts.js: fields follow the role (data-for-roles), the preview card follows the typing,
     and the password gets Make one, Show and Copy. Without JavaScript every field shows and the form still works. --}}
@extends('layout.admin-layout')
@use('App\Enums\UserRole')

@php
    $breadcrumbs = [['label' => 'Create account']];
@endphp

@section('title', 'Create account')
@section('heading', 'Accounts')

@php
    $label = 'mb-1.5 block text-xs font-semibold text-text-primary';
    $hint = 'mt-1 text-xs text-text-muted';
    $fieldError = 'mt-1 text-xs text-red-600';
    $chosenRole = old('role', UserRole::Faculty->value);
    $roleCards = [
        UserRole::Faculty->value => ['Teaches classes. Can be trusted to send emergency alerts.', 'M4 6.5A2.5 2.5 0 0 1 6.5 4H20v14H6.5A2.5 2.5 0 0 0 4 20.5zm0 0v14M8 8h8'],
        UserRole::Staff->value => ['Works in an office, the clinic or security. Can be trusted to send alerts.', 'M4 21V7l8-4 8 4v14M9 21v-6h6v6M9 10h.01M15 10h.01'],
        UserRole::Student->value => ['Usually registers with their COR. Make one here only if they can’t.', 'M12 4 2 9l10 5 10-5zM6 11v5c3 2 9 2 12 0v-5'],
    ];
@endphp

@section('content.admin')
    <div class="flex flex-col gap-6">
        @include('portal.page-title', ['title' => 'Create account', 'lead' => 'They can sign in as soon as you save, on the website and the mobile app.'])

        <form method="POST" action="{{ route('admin.accounts.store') }}" novalidate data-submit-once data-account-create
            class="folk-form folk-form-new">
            @csrf

            <div>
                <header><a href="{{ route('admin.accounts.index') }}" class="bldg-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>All accounts</a></header>
                {{-- 1. Role --}}
                <fieldset @error('role') aria-describedby="role-error" @enderror>
                    <legend>What kind of account?</legend>
                    <div class="grid gap-3 sm:grid-cols-3">
                        @foreach ($roles as $option)
                            <label class="relative">
                                <input type="radio" name="role" value="{{ $option->value }}" @checked($chosenRole === $option->value) class="peer sr-only" data-role-choice>
                                <span class="flex h-full cursor-pointer flex-col gap-2 rounded-xl border-2 border-border p-4 transition peer-checked:border-primary peer-checked:bg-primary/[.04] peer-focus-visible:ring-4 peer-focus-visible:ring-secondary/40 hover:border-primary/50">
                                    <svg class="size-6 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
                                        stroke-linejoin="round" aria-hidden="true">
                                        <path d="{{ $roleCards[$option->value][1] }}" />
                                    </svg>
                                    <span class="font-semibold">{{ $option->label() }}</span>
                                    <span class="text-xs leading-5 text-text-muted">{{ $roleCards[$option->value][0] }}</span>
                                </span>
                            </label>
                        @endforeach
                    </div>
                    @error('role') <p id="role-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                </fieldset>

                {{-- 2. Who they are --}}
                <section aria-labelledby="who-heading" class="grid gap-4 sm:grid-cols-3">
                    <h2 id="who-heading" class="sm:col-span-3">Who they are</h2>
                    @foreach (['first_name' => 'First name', 'middle_name' => 'Middle name', 'last_name' => 'Last name'] as $field => $text)
                        <div>
                            <div class="mb-1.5 flex items-baseline justify-between gap-3">
                                <label for="{{ $field }}" class="text-xs font-semibold text-text-primary">{{ $text }} @if ($field === 'middle_name') <span class="font-normal text-text-muted">(optional)</span> @endif</label>
                                @include('partials.char-counter', ['for' => $field, 'max' => \App\Models\User::NAME_MAX, 'value' => old($field)])
                            </div>
                            <input id="{{ $field }}" name="{{ $field }}" type="text" maxlength="{{ \App\Models\User::NAME_MAX }}" autocomplete="off" value="{{ old($field) }}"
                                @if ($field !== 'middle_name') required @endif data-preview-source="{{ $field }}" class="login-input"
                                @error($field) aria-invalid="true" aria-describedby="{{ $field }}-error" @enderror>
                            @error($field) <p id="{{ $field }}-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                        </div>
                    @endforeach

                    <div data-for-roles="student faculty staff">
                        <label for="school_id" class="{{ $label }}">
                            <span data-id-label-student @if ($chosenRole !== 'student') hidden @endif>Student ID</span>
                            <span data-id-label-employee @if ($chosenRole === 'student') hidden @endif>Employee ID <span class="font-normal text-text-muted">(optional)</span></span>
                        </label>
                        <input id="school_id" name="school_id" type="text" maxlength="20" autocomplete="off" value="{{ old('school_id') }}" data-preview-source="school_id"
                            class="login-input tabular-nums" aria-describedby="school_id-hint @error('school_id') school_id-error @enderror" @error('school_id') aria-invalid="true" @enderror>
                        <p id="school_id-hint" class="{{ $hint }}">Students: the 8 digits on their COR.</p>
                        @error('school_id') <p id="school_id-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                    </div>

                    <div class="sm:col-span-2" data-for-roles="student faculty">
                        <label for="program_code" class="{{ $label }}">Program <span data-program-optional class="font-normal text-text-muted" @if ($chosenRole === 'student') hidden @endif>(optional for faculty)</span></label>
                        <select id="program_code" name="program_code" data-preview-source="program_code" class="login-input"
                            @error('program_code') aria-invalid="true" aria-describedby="program_code-error" @enderror>
                            <option value="">No program</option>
                            @foreach ($programs as $college => $collegePrograms)
                                <optgroup label="{{ $college }}">
                                    @foreach ($collegePrograms as $program)
                                        <option value="{{ $program->code }}" @selected(old('program_code') === $program->code)>{{ $program->name }}</option>
                                    @endforeach
                                </optgroup>
                            @endforeach
                        </select>
                        @error('program_code') <p id="program_code-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                    </div>
                </section>

                {{-- 3. Signing in --}}
                <section aria-labelledby="signin-heading" class="grid gap-4">
                    <h2 id="signin-heading">Signing in</h2>
                    <div>
                        <label for="email" class="{{ $label }}">Email</label>
                        <input id="email" name="email" type="email" required maxlength="255" autocomplete="off" autocapitalize="none" spellcheck="false"
                            value="{{ old('email') }}" data-preview-source="email" class="login-input"
                            @error('email') aria-invalid="true" aria-describedby="email-error" @enderror>
                        @error('email') <p id="email-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                    </div>
                    <div>
                        <label for="password" class="{{ $label }}">Temporary password</label>
                        <div class="flex flex-wrap gap-2">
                            <input id="password" name="password" type="password" required autocomplete="new-password" data-password-field
                                class="login-input min-w-0 flex-1 font-medium tracking-wide" aria-describedby="password-hint @error('password') password-error @enderror"
                                @error('password') aria-invalid="true" @enderror>
                            <button type="button" data-password-generate hidden
                                class="bldg-act">Make one</button>
                            <button type="button" data-password-show hidden aria-pressed="false"
                                class="bldg-act">Show</button>
                            <button type="button" data-password-copy hidden
                                class="bldg-act">Copy</button>
                        </div>
                        <p id="password-hint" class="{{ $hint }}">At least 8 characters, with letters and numbers. Give it to them in person; they can change it in Settings.</p>
                        <p data-password-status aria-live="polite" class="mt-1 text-xs font-medium text-emerald-700 empty:hidden"></p>
                        @error('password') <p id="password-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                    </div>
                </section>

                {{-- 4. Alerts (faculty and staff) --}}
                <label data-for-roles="faculty staff" class="set">
                    <span>
                        <b>Can send emergency alerts</b>
                        <small>For security guards, the clinic and DRRM staff. They can warn everyone from their own portal, and end the alert. You can change this any time.</small>
                    </span>
                    <input type="checkbox" role="switch" name="trusted_for_alerts" value="1" class="flip" @checked(old('trusted_for_alerts')) data-preview-source="trusted_for_alerts">
                </label>

                <div class="flex flex-wrap items-center gap-3">
                    <button type="submit" class="btn btn-primary">
                        Create account
                    </button>
                    <a href="{{ route('admin.accounts.index') }}" class="btn btn-soft">Cancel</a>
                </div>
            </div>

            {{-- The account being made, as it will show in Accounts (js/accounts.js). --}}
            <aside aria-label="Preview">
                <div>
                    <span class="face" data-preview="initials" data-role="{{ $chosenRole }}">?</span>
                    <p data-preview="name">New account</p>
                    <p><span data-preview="role">{{ UserRole::from($chosenRole)->label() }}</span><span data-preview="trusted" hidden>, can send alerts</span></p>
                    <dl>
                        <div><dt>Email</dt><dd data-preview="email">Not yet</dd></div>
                        <div><dt>ID</dt><dd data-preview="school_id">None</dd></div>
                        <div><dt>Program</dt><dd data-preview="program_code">None</dd></div>
                    </dl>
                    <p>This is how they’ll show up in Accounts.</p>
                </div>
            </aside>
        </form>
    </div>
@endsection
