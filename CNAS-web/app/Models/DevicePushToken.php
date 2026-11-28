<?php

namespace App\Models;

use Database\Factories\DevicePushTokenFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Prunable;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * The mobile app's Expo push token (POST /api/push-tokens). Every token gets every alert push (SendExpoAlertPush),
 * guests included. user_id is only set from a signed-in request and never from the request body.
 *
 * @property string $expo_token
 * @property ?int $user_id
 * @property ?int $personal_access_token_id The app session (Sanctum token) that linked it; null once that session ends.
 * @property string $platform
 * @property ?string $device_name
 * @property Carbon $last_seen_at
 */
#[Fillable(['expo_token', 'platform', 'device_name', 'last_seen_at'])]
class DevicePushToken extends Model
{
    /** @use HasFactory<DevicePushTokenFactory> */
    use HasFactory, Prunable;

    /** "ExponentPushToken[xxxx]" (and the newer "ExpoPushToken[xxxx]"). */
    public const FORMAT = '/^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/';

    /**
     * A guest phone (no account) that hasn't opened the app for this long is deleted (model:prune, daily). The app sends
     * its token on every start, so a phone in use never gets this old. Linked phones are kept until sign-out or account
     * deletion.
     */
    public const GUEST_PRUNE_DAYS = 60;

    /**
     * @return Builder<static>
     */
    public function prunable(): Builder
    {
        return static::query()->whereNull('user_id')->where('last_seen_at', '<', now()->subDays(self::GUEST_PRUNE_DAYS));
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'last_seen_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return BelongsTo<PersonalAccessToken, $this>
     */
    public function accessToken(): BelongsTo
    {
        return $this->belongsTo(PersonalAccessToken::class, 'personal_access_token_id');
    }

    /**
     * Linked to an account other than $user (a guest when null) by an app session that still exists and hasn't
     * expired. Then only that account may relink or delete it, or /api/logout from that phone unlink it
     * (deploy-review #33). Once that session ends (sign-out, the 30-day expiry, a password change), the link no longer
     * protects the token, so a phone that was signed out offline doesn't stay stuck on the old account.
     */
    public function isHeldByAnotherAccount(?User $user): bool
    {
        if ($this->user_id === null || $this->user_id === $user?->id) {
            return false;
        }

        $session = $this->accessToken;
        if ($session === null || $session->expires_at?->isPast()) {
            return false;
        }

        $minutes = config('sanctum.expiration');

        return ! $minutes || $session->created_at->gt(now()->subMinutes((int) $minutes));
    }
}
