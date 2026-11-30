<?php

namespace App\Http\Controllers\Api;

use App\Enums\LoginMethod;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\LoginRequest;
use App\Http\Resources\UserResource;
use App\Models\DevicePushToken;
use App\Services\LoginActivityLogger;
use App\Services\LoginService;
use App\Services\SignIns;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Sanctum token sign-in for the mobile app: one token per device, named after it.
 * Tokens expire after sanctum.expiration (30 days).
 */
class AuthController extends Controller
{
    /**
     * Everything after the password check is shared with "Continue with Google" (SignIns): like the web, an unverified
     * account gets a code, and the app shows its verify screen (email_verified false).
     */
    public function login(LoginRequest $request, LoginService $logins, SignIns $signIns): JsonResponse
    {
        $user = $logins->attempt($request->string('login')->toString(), $request->string('password')->toString());

        return $signIns->issueToken($request, $user, $request->string('device_name')->trim()->toString(), LoginMethod::Password);
    }

    public function me(Request $request): UserResource
    {
        return new UserResource($request->user()->loadMissing(['college', 'program']));
    }

    /**
     * Revoke only the token used for this request; the user's other devices stay signed in. The app sends its
     * `expo_token`: that phone keeps getting alerts, as a guest (no longer linked to this account).
     */
    public function logout(Request $request, LoginActivityLogger $activity): Response
    {
        $request->validate(['expo_token' => ['nullable', 'string', 'max:255']]);
        $user = $request->user();
        $token = $user->currentAccessToken();

        if ($request->filled('expo_token')) {
            DevicePushToken::where('expo_token', $request->string('expo_token')->toString())
                ->where('user_id', $user->id)
                ->update(['user_id' => null, 'personal_access_token_id' => null]);
        }

        $activity->recordTokenLogout($token);
        $token->delete();

        return response()->noContent();
    }
}
