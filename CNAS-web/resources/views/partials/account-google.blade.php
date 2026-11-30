{{-- Settings → My account → Google account, for the admin and the portals (Auth\GoogleController, docs/registration.md
     "Sign in with Google"). Link sends the user to Google's account chooser; any Google account can be linked, even
     with a different email. Unlink asks first. Hidden while Google sign-in isn't set up (.env GOOGLE_*). --}}
@use('App\Services\Google\GoogleSignIn')
@if (GoogleSignIn::enabledOnWeb())
    @php($linked = $user->hasGoogleLinked())
    <div class="grid gap-3 border-t border-border px-5 py-5" id="google-account">
        <h3 class="text-sm font-semibold">Google account</h3>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border px-4 py-3.5 {{ $linked ? 'border-safe/30 bg-safe-tint' : 'border-border bg-bg-light' }}">
            <span class="relative grid size-11 shrink-0 place-items-center rounded-full bg-white shadow-sm ring-1 ring-black/5">
                @include('partials.google-logo', ['class' => 'size-5'])
                @if ($linked)
                    {{-- A small check on the G: this account opens with Google. --}}
                    <span class="absolute -right-0.5 -bottom-0.5 grid size-4.5 place-items-center rounded-full bg-safe text-white ring-2 ring-white" aria-hidden="true">
                        <svg class="size-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                    </span>
                @endif
            </span>

            <div class="min-w-0 flex-1 basis-56">
                @if ($linked)
                    <p class="text-sm font-semibold text-text-primary">Linked</p>
                    <p class="text-sm text-text-muted">
                        Since {{ $user->google_linked_at?->timezone('Asia/Manila')->format('M j, Y') ?? 'your first Google sign-in' }}.
                        “Continue with Google” signs in to this account, on the website and in the app.
                    </p>
                @else
                    <p class="text-sm font-semibold text-text-primary">Not linked</p>
                    <p class="text-sm text-text-muted">Sign in with one tap. Any Google account works, even one with a different email.</p>
                @endif
            </div>

            @if ($linked)
                <form method="POST" action="{{ route('google.unlink') }}" data-confirm="Unlink your Google account? You'll sign in with your ID number or email and password." data-submit-once>
                    @csrf
                    @method('DELETE')
                    <button type="submit" class="min-h-11 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-primary transition hover:border-secondary hover:bg-secondary/10 disabled:opacity-60">
                        Unlink
                    </button>
                </form>
            @else
                <form method="POST" action="{{ route('google.link') }}" data-submit-once>
                    @csrf
                    {{-- Google's light button: white, #747775 outline, #1F1F1F text, the four-colour G. --}}
                    <button type="submit" class="google-button min-h-11 rounded-lg px-4 text-sm">
                        @include('partials.google-logo', ['class' => 'size-4.5'])
                        Link Google
                    </button>
                </form>
            @endif
        </div>

        <p class="text-xs text-text-muted">
            Google sends us your Google account ID, name and email only to sign you in. We keep the account ID, nothing else.
        </p>
    </div>
@endif
