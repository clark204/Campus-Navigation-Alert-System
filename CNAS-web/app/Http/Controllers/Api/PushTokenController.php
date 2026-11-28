<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\StorePushTokenRequest;
use App\Models\DevicePushToken;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * The mobile app's alert push (docs/alerts.md, "Phone push"). Public like web push: guests get alerts too. A valid
 * Sanctum bearer token links the phone to that account; a guest call never unlinks a token an account owns (same
 * rule as PushSubscriptionController). Turning alerts off in the app deletes it.
 *
 * Ownership (deploy-review #33): a phone linked to an account, by an app session that still exists, can only be relinked
 * or deleted by that same account (or unlinked by its /api/logout). A guest or another account gets the answer a
 * successful call would give and nothing changes, so the call doesn't show whether the token exists.
 *
 * Limits (deploy-review #24): the `push-tokens` limiter (per phone and per IP), at most cnas.push_tokens
 * .guest_per_ip_per_day new guest phones per IP a day, and guest phones unseen for DevicePushToken::GUEST_PRUNE_DAYS
 * are pruned.
 */
class PushTokenController extends Controller
{
    public const GUEST_CAP_MESSAGE = 'Too many new phones from this network today. Please try again tomorrow.';

    public function store(StorePushTokenRequest $request): JsonResponse
    {
        $user = $request->user('sanctum');
        $token = DevicePushToken::firstOrNew(['expo_token' => $request->validated('expo_token')]);

        if ($token->exists && $token->isHeldByAnotherAccount($user)) {
            return response()->json(['subscribed' => true, 'linked' => $user !== null]);
        }

        $token->fill([
            'platform' => $request->validated('platform'),
            'device_name' => $request->validated('device_name'),
            'last_seen_at' => now(),
        ]);

        // The route has no auth middleware, so an invalid or expired bearer token simply counts as a guest. A guest call
        // never unlinks a phone from its account.
        if ($user) {
            $token->user()->associate($user);
            $session = $user->currentAccessToken();
            $token->forceFill(['personal_access_token_id' => $session instanceof PersonalAccessToken ? $session->id : null]);
        }

        // Only a brand-new guest phone counts: a phone already known, or one that is signed in, is always accepted.
        $newGuest = ! $token->exists && $token->user_id === null;
        $capKey = 'push-tokens:new-guests:'.$request->ip();
        if ($newGuest && RateLimiter::tooManyAttempts($capKey, (int) config('cnas.push_tokens.guest_per_ip_per_day'))) {
            return response()->json(['message' => self::GUEST_CAP_MESSAGE], 429, ['Retry-After' => RateLimiter::availableIn($capKey)]);
        }

        $token->save();

        if ($newGuest) {
            RateLimiter::hit($capKey, 24 * 60 * 60);
        }

        return response()->json(['subscribed' => true, 'linked' => $token->user_id !== null]);
    }

    public function destroy(Request $request): Response
    {
        $request->validate(['expo_token' => ['required', 'string', 'max:255', 'regex:'.DevicePushToken::FORMAT]]);

        $token = DevicePushToken::where('expo_token', $request->string('expo_token')->toString())->first();

        if ($token && ! $token->isHeldByAnotherAccount($request->user('sanctum'))) {
            $token->delete();
        }

        return response()->noContent();
    }
}
