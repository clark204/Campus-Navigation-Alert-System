{{-- Settings → My account (AccountController, shared with the portals): the email and Google account this admin signs in
     with, and the password. --}}
@php
    $passwords = [
        ['current_password', 'Current password', 'current-password', []],
        ['password', 'New password', 'new-password', ['length' => '8 characters', 'letter' => 'A letter', 'number' => 'A number']],
        ['password_confirmation', 'New password again', 'new-password', ['match' => 'Both are the same']],
    ];
@endphp
<header>
    <h2>My account</h2>
    <p>{{ implode(', ', array_filter([$user->full_name, $user->school_id])) }}</p>
    @include('admin.settings-message', ['section' => 'account', 'class' => 'mt-4'])
</header>

<div class="mine">
    <div class="mine-in">
        @include('partials.account-email-form', ['routes' => 'admin.settings.account', 'primaryButton' => 'btn btn-primary'])
        @include('partials.account-google')
    </div>

    <form method="POST" action="{{ route('admin.settings.account.password') }}" novalidate data-submit-once data-password-form>
        @csrf
        @method('PUT')
        <h3>Password</h3>
        @foreach ($passwords as [$field, $name, $autocomplete, $rules])
            @php
                $error = $errors->getBag('accountPassword')->first($field);
                $describedBy = implode(' ', array_filter([$rules ? "{$field}-hint" : null, $error ? "{$field}-error" : null]));
            @endphp
            <div class="f">
                <label for="{{ $field }}">{{ $name }}</label>
                <input id="{{ $field }}" name="{{ $field }}" type="password" required autocomplete="{{ $autocomplete }}" class="login-input"
                    @if ($describedBy) aria-describedby="{{ $describedBy }}" @endif @if ($error) aria-invalid="true" @endif>
                @if ($error) <p id="{{ $field }}-error" class="f-wrong">{{ $error }}</p> @endif
                @if ($rules)
                    <ul id="{{ $field }}-hint" class="rules">
                        @foreach ($rules as $rule => $words)
                            <li data-rule="{{ $rule }}">{{ $words }}<span class="sr-only" data-rule-done hidden>, done</span></li>
                        @endforeach
                    </ul>
                @endif
            </div>
        @endforeach
        <div class="save"><button type="submit" class="btn btn-primary">Change password</button></div>
        <p class="note">You are signed out on every other browser and in the app. This one stays signed in.</p>
    </form>
</div>
