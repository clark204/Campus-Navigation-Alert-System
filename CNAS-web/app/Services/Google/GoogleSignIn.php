<?php

namespace App\Services\Google;

use App\Models\User;
use Illuminate\Support\Str;

/**
 * "Continue with Google": signs in to an existing account only, never creates one (registration needs the COR).
 * Shared by the website (Auth\GoogleController) and the app (Api\GoogleAuthController). docs/registration.md.
 *
 * An account is found by its linked Google ID first. Otherwise by email: only when Google says the email is verified,
 * the TCC NAV email is verified too (a mistyped sign-up email may belong to someone else), and the account is not
 * the admin's (admins only sign in with a Google account they linked in Settings). The first email match links it.
 */
class GoogleSignIn
{
    public const NO_ACCOUNT_MESSAGE = 'No TCC NAV account uses this Google account. Create an account with your COR first, or sign in and link Google in Settings.';

    public const ADMIN_NOT_LINKED_MESSAGE = 'Administrator accounts can only use a Google account linked in Settings. Sign in with your password, then link Google in Settings → My account.';

    public const EMAIL_NOT_VERIFIED_MESSAGE = 'Your TCC NAV email isn’t verified yet. Sign in with your ID number and password and verify your email, or link Google in Settings.';

    public const TAKEN_MESSAGE = 'This Google account is already linked to another TCC NAV account.';

    public const NEEDS_PASSWORD_MESSAGE = 'Set a password before you unlink Google, so you can still sign in.';

    public const LINKED_MESSAGE = 'Google account linked. You can now use “Continue with Google” to sign in.';

    public const UNLINKED_MESSAGE = 'Google account unlinked. Sign in with your ID number or email and password.';

    /**
     * The website needs the Web client's ID, secret and redirect URI (.env GOOGLE_*). Off: no Google button, and the
     * Google routes answer 404.
     */
    public static function enabledOnWeb(): bool
    {
        return filled(config('services.google.client_id'))
            && filled(config('services.google.client_secret'))
            && filled(config('services.google.redirect'));
    }

    /**
     * The app's ID tokens only need the Web client ID (their audience).
     */
    public static function enabledInApp(): bool
    {
        return filled(config('services.google.client_id'));
    }

    /**
     * The account this Google account signs in to.
     *
     * @throws GoogleSignInException with the message to show when there is none, or it can't use Google.
     */
    public function findUser(GoogleIdentity $google): User
    {
        $linked = User::where('google_id', $google->id)->first();

        if ($linked !== null) {
            return $linked;
        }

        $user = $google->emailVerified && $google->email !== ''
            ? User::whereRaw('LOWER(email) = ?', [Str::lower(trim($google->email))])->first()
            : null;

        if ($user === null) {
            throw new GoogleSignInException(self::NO_ACCOUNT_MESSAGE);
        }

        if ($user->isAdmin()) {
            throw new GoogleSignInException(self::ADMIN_NOT_LINKED_MESSAGE);
        }

        if (! $user->hasVerifiedEmail()) {
            throw new GoogleSignInException(self::EMAIL_NOT_VERIFIED_MESSAGE);
        }

        // First sign-in by email: link it, so it keeps working if either email changes. An account already linked to
        // another Google account keeps that link.
        if (! $user->hasGoogleLinked()) {
            $this->saveLink($user, $google);
        }

        return $user;
    }

    /**
     * Settings → Google account → Link: the signed-in user links this Google account, whatever its email.
     *
     * @throws GoogleSignInException when it is linked to another account.
     */
    public function link(User $user, GoogleIdentity $google): void
    {
        $owner = User::where('google_id', $google->id)->first();

        if ($owner !== null && ! $owner->is($user)) {
            throw new GoogleSignInException(self::TAKEN_MESSAGE);
        }

        if ($user->google_id !== $google->id) {
            $this->saveLink($user, $google);
        }
    }

    /**
     * Settings → Google account → Unlink. Only with a password, so the user can't lock themselves out.
     *
     * @throws GoogleSignInException when the account has no password.
     */
    public function unlink(User $user): void
    {
        if (blank($user->getAuthPassword())) {
            throw new GoogleSignInException(self::NEEDS_PASSWORD_MESSAGE);
        }

        $user->forceFill(['google_id' => null, 'google_linked_at' => null])->save();
    }

    private function saveLink(User $user, GoogleIdentity $google): void
    {
        $user->forceFill(['google_id' => $google->id, 'google_linked_at' => now()])->save();
    }
}
