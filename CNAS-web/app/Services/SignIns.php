<?php

namespace App\Services;

use App\Enums\EmailCodePurpose;
use App\Enums\LoginChannel;
use App\Enums\LoginMethod;
use App\Http\Resources\UserResource;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

/**
 * What happens once we know who is signing in, the same for a password (LoginService) and Google
 * (Google\GoogleSignIn): the session or app token, the sign-in history row, the verify-email code for accounts that
 * still need one, and where the user goes next (User::nextRoute: temporary password → verify email → home).
 */
class SignIns
{
    public function __construct(private LoginActivityLogger $activity, private EmailCodes $codes) {}

    /**
     * Website: sign in to the session and go to the user's next page.
     */
    public function startSession(Request $request, User $user, bool $remember, LoginMethod $method): RedirectResponse
    {
        Auth::login($user, $remember);
        $request->session()->regenerate();

        $login = $this->activity->recordLogin($user, LoginChannel::Web, $request, method: $method);
        $request->session()->put(LoginActivityLogger::SESSION_KEY, $login->id);

        // Always the role's own dashboard, never the page that sent a guest here: that page may belong to another role.
        $request->session()->forget('url.intended');

        $this->sendVerificationCode($user);

        return redirect()->route($user->nextRoute());
    }

    /**
     * Mobile app: a Sanctum token named after the device, and the user. The app shows its verify screen while
     * email_verified is false, and "Set a new password" while must_change_password is true.
     */
    public function issueToken(Request $request, User $user, string $deviceName, LoginMethod $method): JsonResponse
    {
        $token = $user->createToken($deviceName);

        $this->activity->recordLogin($user, LoginChannel::Api, $request, $token->accessToken, $deviceName, $method);
        $this->sendVerificationCode($user);

        return response()->json([
            'token' => $token->plainTextToken,
            'user' => new UserResource($user->loadMissing(['college', 'program'])),
        ]);
    }

    /**
     * Accounts the admin created, and older accounts, verify their email on their next sign-in. With a temporary
     * password they first choose their own; the code waits for them meanwhile. Not sent again while one is usable.
     */
    private function sendVerificationCode(User $user): void
    {
        if ($user->needsEmailVerification()) {
            $this->codes->sendUnlessPending($user, EmailCodePurpose::VerifyEmail);
        }
    }
}
