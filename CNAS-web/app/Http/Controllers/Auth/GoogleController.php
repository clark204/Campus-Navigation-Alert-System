<?php

namespace App\Http\Controllers\Auth;

use App\Enums\LoginMethod;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Google\GoogleIdentity;
use App\Services\Google\GoogleSignIn;
use App\Services\Google\GoogleSignInException;
use App\Services\SignIns;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\AbstractProvider;
use Laravel\Socialite\Two\InvalidStateException;
use Throwable;

/**
 * "Continue with Google" on the sign-in page, and Settings → Google account (Link / Unlink), through Socialite.
 * One callback URL for both, so Google Cloud needs only one redirect URI: the session remembers which one started.
 * Socialite checks the `state` it put in the session (CSRF). docs/registration.md "Sign in with Google".
 */
class GoogleController extends Controller
{
    private const INTENT_KEY = 'google.intent';

    private const CANCELLED_MESSAGE = 'Google sign-in was cancelled.';

    private const EXPIRED_MESSAGE = 'That Google sign-in expired. Please try again.';

    private const FAILED_MESSAGE = 'Google sign-in didn’t work. Please try again, or sign in with your ID number or email.';

    /**
     * Sign-in page → Google.
     */
    public function redirect(Request $request): RedirectResponse
    {
        $request->session()->put(self::INTENT_KEY, 'login');

        return $this->google()->redirect();
    }

    /**
     * Settings → Link Google → Google. Any Google account can be linked, whatever its email.
     */
    public function link(Request $request): RedirectResponse
    {
        $request->session()->put(self::INTENT_KEY, 'link');

        return $this->google()->redirect();
    }

    public function unlink(Request $request, GoogleSignIn $google): RedirectResponse
    {
        $user = $request->user();

        try {
            $google->unlink($user);
        } catch (GoogleSignInException $exception) {
            return $this->backToSettings($user, error: $exception->getMessage());
        }

        return $this->backToSettings($user, status: GoogleSignIn::UNLINKED_MESSAGE);
    }

    /**
     * Google → here. Cancelling (?error=access_denied), an expired or forged state, and every refusal end on the page
     * that started it with a toast (sign-in page) or the Settings error (linking).
     */
    public function callback(Request $request, GoogleSignIn $google, SignIns $signIns): RedirectResponse
    {
        $user = $request->user();
        $linking = $request->session()->pull(self::INTENT_KEY) === 'link' && $user !== null;
        $fail = fn (string $message): RedirectResponse => $linking
            ? $this->backToSettings($user, error: $message)
            : redirect()->route('login')->with('warning', $message);

        if ($request->filled('error')) {
            return $fail($request->query('error') === 'access_denied' ? self::CANCELLED_MESSAGE : self::FAILED_MESSAGE);
        }

        try {
            $identity = GoogleIdentity::fromSocialite($this->google()->user());
        } catch (InvalidStateException) {
            return $fail(self::EXPIRED_MESSAGE);
        } catch (Throwable $exception) {
            report($exception);

            return $fail(self::FAILED_MESSAGE);
        }

        try {
            if ($linking) {
                $google->link($user, $identity);

                return $this->backToSettings($user, status: GoogleSignIn::LINKED_MESSAGE);
            }

            // Already signed in (another tab): nothing to do.
            if ($user !== null) {
                return redirect()->route($user->nextRoute());
            }

            return $signIns->startSession($request, $google->findUser($identity), false, LoginMethod::Google);
        } catch (GoogleSignInException $exception) {
            return $fail($exception->getMessage());
        }
    }

    private function google(): AbstractProvider
    {
        abort_unless(GoogleSignIn::enabledOnWeb(), 404);

        /** @var AbstractProvider $provider */
        $provider = Socialite::driver('google');

        // Always show the account chooser, so a shared computer doesn't sign in to the last person's Google account.
        return $provider->scopes(['openid', 'email', 'profile'])->with(['prompt' => 'select_account']);
    }

    private function backToSettings(User $user, ?string $status = null, ?string $error = null): RedirectResponse
    {
        $redirect = redirect($user->settingsUrl('my-account'))->with('section', 'account');

        return $status !== null ? $redirect->with('status', $status) : $redirect->with('error', $error);
    }
}
