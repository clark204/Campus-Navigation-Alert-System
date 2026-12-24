{{-- One account, beside the Accounts list (admin/accounts-page): who they are, "Edit details", the switch "Can send
     emergency alerts" and faculty or staff (both only for faculty and staff), a temporary password for someone who forgot
     theirs, and deleting. Everything is a plain form, so it works without JavaScript. Deleting shows what goes and asks for
     the account's email; the button stays off until it matches (js/accounts.js) and the server checks it again
     (DeleteAccountRequest). Administrators edit their own details in Settings and can't be deleted here. --}}
@use('App\Enums\UserRole')
@php
    $campusTime = fn ($time, $format = 'M j, Y, g:i A') => $time->timezone('Asia/Manila')->format($format);
    $presence = match (true) {
        $account->isOnline() => 'Online now',
        $account->last_seen_at !== null => 'Last seen '.$account->last_seen_at->diffForHumans(),
        default => 'Hasn’t signed in yet',
    };
    $lastSignIn = $account->latestLoginActivity;
    $facts = array_filter([
        'Middle name' => $account->middle_name,
        'Role' => $account->role->label(),
        $account->role === UserRole::Student ? 'Student ID' : 'Employee ID' => $account->school_id,
        'Program' => $account->program?->name,
        'College' => $account->program?->college?->name,
        'Joined' => $account->created_at ? $campusTime($account->created_at, 'M j, Y') : null,
        'Last sign-in' => $lastSignIn ? $campusTime($lastSignIn->logged_in_at) : null,
        'Signed in with' => $lastSignIn ? implode(', ', array_filter([$lastSignIn->device_type->label(), $lastSignIn->channel->label(), $lastSignIn->method === App\Enums\LoginMethod::Google ? 'Google' : null])) : null,
        'Sign-ins' => $signInCount ? number_format($signInCount).' in '.\App\Models\LoginActivity::RETENTION_DAYS.' days' : null,
        'Alerts sent' => $alertsSent ? number_format($alertsSent) : null,
    ]);
    $trusted = $account->isTrustedForAlerts();
    $passwordErrors = $errors->getBag('temporaryPassword');
    $deleteErrors = $errors->getBag('deleteAccount');
    // Back to the list as it was: the same filters and page.
    $back = $accounts->currentPage() > 1 ? $accounts->url($accounts->currentPage()) : route('admin.accounts.index', $filters);
@endphp
<div class="who">
    <a href="{{ $back }}" class="bldg-back" data-desk-link="close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>All accounts</a>
    <header>
        @include('admin.face', ['person' => $account])
        <div>
            <h2>{{ $account->full_name }}</h2>
            <p>{{ $account->email }}@if ($account->needsEmailVerification()) (not verified yet)@endif</p>
        </div>
    </header>
    <p class="who-now" @if ($account->isOnline()) data-online @endif>{{ $presence }}</p>

    <dl>
        @foreach ($facts as $name => $value)
            <div><dt>{{ $name }}</dt><dd>{{ $value }}</dd></div>
        @endforeach
    </dl>

    @if ($account->isAdmin())
        <p class="who-note">Administrators can always send alerts. They change their own details in Settings. Administrator accounts can’t be deleted here, so the console always has an admin.</p>
    @else
        <a href="{{ route('admin.accounts.edit', $account) }}" class="btn btn-soft">Edit details</a>

        @if ($account->canBeTrustedForAlerts())
            <form method="POST" action="{{ route('admin.accounts.trust', $account) }}" class="set" data-submit-once
                @unless ($trusted) data-confirm="Let {{ $account->full_name }} send emergency alerts to everyone?" @endunless>
                @csrf
                @method('PATCH')
                <input type="hidden" name="trusted" value="{{ $trusted ? 0 : 1 }}">
                <span>
                    <b id="alerts-name">Can send emergency alerts</b>
                    <small id="alerts-words">{{ $trusted ? 'On since '.$campusTime($account->alert_trusted_at, 'M j, Y').'. They can warn everyone from their portal.' : 'For people who must warn everyone fast, like guards or the clinic.' }}</small>
                </span>
                <button type="submit" class="flip" role="switch" aria-checked="{{ $trusted ? 'true' : 'false' }}" aria-labelledby="alerts-name" aria-describedby="alerts-words"></button>
            </form>
        @endif

        @if (in_array($account->role, [UserRole::Faculty, UserRole::Staff], true))
            {{-- Faculty get "My classes"; staff, who don't teach, don't. --}}
            <form method="POST" action="{{ route('admin.accounts.role', $account) }}" class="pick" role="group" aria-labelledby="teaches">
                @csrf
                @method('PATCH')
                <b id="teaches">Teaches classes?</b>
                @foreach ([[UserRole::Faculty, 'Yes, faculty'], [UserRole::Staff, 'No, staff']] as [$option, $words])
                    <button type="{{ $account->role === $option ? 'button' : 'submit' }}" name="role" value="{{ $option->value }}" aria-pressed="{{ $account->role === $option ? 'true' : 'false' }}">{{ $words }}</button>
                @endforeach
            </form>
        @endif

        <div>
            <details id="temporary-password-box" class="more" @if ($passwordErrors->any()) open @endif>
                <summary>Forgot their password @if ($account->must_change_password)<small>Waiting for them to change it</small>@endif</summary>
                <form method="POST" action="{{ route('admin.accounts.password', $account) }}" novalidate data-submit-once data-password-tools data-desk-typed="set the temporary password"
                    data-confirm="Set a temporary password for {{ $account->full_name }}? They’ll be signed out everywhere.">
                    @csrf
                    @method('PATCH')
                    <p>Check in person that it’s them, then give them a temporary password. They’re signed out everywhere and choose their own at the next sign-in.</p>
                    <label for="temporary-password">Temporary password</label>
                    <div class="with-act">
                        <input id="temporary-password" name="password" type="password" required autocomplete="new-password" data-password-field class="login-input"
                            aria-describedby="temporary-password-hint @if ($passwordErrors->has('password')) temporary-password-error @endif" @if ($passwordErrors->has('password')) aria-invalid="true" autofocus @endif>
                        <button type="button" class="bldg-act" data-password-generate hidden>Make one</button>
                        <button type="button" class="bldg-act" data-password-show hidden aria-pressed="false">Show</button>
                        <button type="button" class="bldg-act" data-password-copy hidden>Copy</button>
                    </div>
                    @if ($passwordErrors->has('password'))
                        <p id="temporary-password-error" class="f-wrong">{{ $passwordErrors->first('password') }}</p>
                    @endif
                    <p id="temporary-password-hint">At least 8 characters, with letters and numbers. It isn’t shown again.</p>
                    <p data-password-status aria-live="polite" class="who-said"></p>
                    <button type="submit" class="btn btn-primary">Set temporary password</button>
                </form>
            </details>

            @if ($canDelete)
                <details id="danger-zone" class="more" data-danger @if ($deleteErrors->any()) open @endif>
                    <summary>Delete this account</summary>
                    <form method="POST" action="{{ route('admin.accounts.destroy', $account) }}" novalidate data-submit-once data-account-delete data-expected="{{ $account->email }}">
                        @csrf
                        @method('DELETE')
                        <p>This can’t be undone. They’re signed out everywhere{{ $deletes ? ', and this goes with the account:' : '.' }}</p>
                        @if ($deletes)
                            <ul>
                                @foreach ($deletes as $what => $count)
                                    <li><b>{{ number_format($count) }}</b> {{ $what }}</li>
                                @endforeach
                            </ul>
                        @endif
                        <p>Alerts they sent and messages they wrote stay, without their name. Their phone keeps getting emergency alerts.</p>
                        <label for="confirm_email">Type <b>{{ $account->email }}</b> to confirm</label>
                        <input id="confirm_email" name="confirm_email" type="text" required autocomplete="off" autocapitalize="none" spellcheck="false" data-delete-confirm class="login-input"
                            @if ($deleteErrors->has('confirm_email')) aria-invalid="true" aria-describedby="confirm_email-error" @endif>
                        @if ($deleteErrors->has('confirm_email'))
                            <p id="confirm_email-error" class="f-wrong">{{ $deleteErrors->first('confirm_email') }}</p>
                        @endif
                        <button type="submit" class="btn who-delete" data-delete-submit>Delete this account</button>
                    </form>
                </details>
            @endif
        </div>
    @endif
</div>
