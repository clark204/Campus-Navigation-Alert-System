{{-- Admin "Edit details" for one account (Admin\AccountController@edit, @update, UpdateAccountRequest): name, ID,
     program and email, with the same rules as Create account for the account's role. The role is switched on the
     account page (faculty or staff); passwords are changed only by their owner. A changed email becomes unverified,
     so the person confirms it with a code at their next sign-in. Admin accounts are edited in Settings. --}}
@extends('layout.admin-layout')
@use('App\Enums\UserRole')

@php
    $breadcrumbs = [['label' => $account->full_name, 'url' => route('admin.accounts.show', $account)], ['label' => 'Edit details']];
@endphp

@section('title', 'Edit '.$account->full_name)
@section('heading', 'Accounts')

@php
    $label = 'mb-1.5 block text-xs font-semibold text-text-primary';
    $hint = 'mt-1 text-xs text-text-muted';
    $fieldError = 'mt-1 text-xs text-red-600';
    $isStudent = $account->role === UserRole::Student;
    $hasProgram = in_array($account->role, [UserRole::Student, UserRole::Faculty], true);
    $chosenProgram = old('program_code', $account->program_code);
@endphp

@section('content.admin')
    <div class="flex flex-col gap-6">
        @include('portal.page-title', ['title' => 'Accounts', 'lead' => 'Changes show everywhere at once, including the mobile app.'])

        <form method="POST" action="{{ route('admin.accounts.update', $account) }}" novalidate data-submit-once class="folk-form">
            @csrf
            @method('PUT')

            <header>
                <a href="{{ route('admin.accounts.show', $account) }}" class="bldg-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>{{ $account->full_name }}</a>
                <div>
                    @include('admin.face', ['person' => $account])
                    <div>
                        <h2>Edit details</h2>
                        <p>{{ $account->role->label() }} account</p>
                    </div>
                </div>
            </header>

            <section aria-labelledby="who-heading" class="grid gap-4 sm:grid-cols-3">
                <h3 id="who-heading" class="sm:col-span-3">Who they are</h3>
                @foreach (['first_name' => 'First name', 'middle_name' => 'Middle name', 'last_name' => 'Last name'] as $field => $text)
                    <div>
                        <div class="mb-1.5 flex items-baseline justify-between gap-3">
                            <label for="{{ $field }}" class="text-xs font-semibold text-text-primary">{{ $text }} @if ($field === 'middle_name') <span class="font-normal text-text-muted">(optional)</span> @endif</label>
                            @include('partials.char-counter', ['for' => $field, 'max' => \App\Models\User::NAME_MAX, 'value' => old($field, $account->{$field})])
                        </div>
                        <input id="{{ $field }}" name="{{ $field }}" type="text" maxlength="{{ \App\Models\User::NAME_MAX }}" autocomplete="off" value="{{ old($field, $account->{$field}) }}"
                            @if ($field !== 'middle_name') required @endif class="login-input"
                            @error($field) aria-invalid="true" aria-describedby="{{ $field }}-error" @enderror>
                        @error($field) <p id="{{ $field }}-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                    </div>
                @endforeach

                <div>
                    <label for="school_id" class="{{ $label }}">
                        @if ($isStudent) Student ID @else Employee ID <span class="font-normal text-text-muted">(optional)</span> @endif
                    </label>
                    <input id="school_id" name="school_id" type="text" maxlength="20" autocomplete="off" value="{{ old('school_id', $account->school_id) }}"
                        @if ($isStudent) required inputmode="numeric" @endif class="login-input tabular-nums"
                        aria-describedby="school_id-hint @error('school_id') school_id-error @enderror" @error('school_id') aria-invalid="true" @enderror>
                    <p id="school_id-hint" class="{{ $hint }}">{{ $isStudent ? 'The 8 digits on their COR. They can sign in with it.' : 'They can sign in with it.' }}</p>
                    @error('school_id') <p id="school_id-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                </div>

                @if ($hasProgram)
                    <div class="sm:col-span-2">
                        <label for="program_code" class="{{ $label }}">Program @unless ($isStudent) <span class="font-normal text-text-muted">(optional)</span> @endunless</label>
                        <select id="program_code" name="program_code" class="login-input" @if ($isStudent) required @endif
                            @error('program_code') aria-invalid="true" aria-describedby="program_code-error" @enderror>
                            @unless ($isStudent) <option value="">No program</option> @endunless
                            @foreach ($programs as $college => $collegePrograms)
                                <optgroup label="{{ $college }}">
                                    @foreach ($collegePrograms as $program)
                                        <option value="{{ $program->code }}" @selected($chosenProgram === $program->code)>{{ $program->name }}</option>
                                    @endforeach
                                </optgroup>
                            @endforeach
                        </select>
                        <p class="{{ $hint }}">Their college follows the program.</p>
                        @error('program_code') <p id="program_code-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                    </div>
                @endif
            </section>

            <section aria-labelledby="signin-heading" class="grid gap-4">
                <h3 id="signin-heading">Signing in</h3>
                <div>
                    <label for="email" class="{{ $label }}">Email</label>
                    <input id="email" name="email" type="email" required maxlength="255" autocomplete="off" autocapitalize="none" spellcheck="false"
                        value="{{ old('email', $account->email) }}" class="login-input"
                        aria-describedby="email-hint @error('email') email-error @enderror" @error('email') aria-invalid="true" @enderror>
                    <p id="email-hint" class="{{ $hint }}">If you change it, they confirm the new email with a code the next time they sign in.</p>
                    @error('email') <p id="email-error" class="{{ $fieldError }}">{{ $message }}</p> @enderror
                </div>
                <p class="text-sm text-text-muted">Their password isn’t here. They change it in their Settings, or you set a temporary one on their account.</p>
            </section>

            <div class="flex flex-wrap items-center gap-3">
                <button type="submit" data-loading-text="Saving…" class="btn btn-primary">
                    <span data-submit-spinner hidden class="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white motion-reduce:animate-none" aria-hidden="true"></span>
                    <span data-submit-label>Save changes</span>
                </button>
                <a href="{{ route('admin.accounts.show', $account) }}" class="btn btn-soft">Cancel</a>
            </div>
        </form>
    </div>
@endsection
