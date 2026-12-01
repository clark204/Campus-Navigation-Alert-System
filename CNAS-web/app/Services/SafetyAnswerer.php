<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Who is answering "I'm safe" / "I need help" (docs/alerts.md): the signed-in account, or a guest on the website. A
 * guest gets a random key in their session on their first answer; the database keeps only its sha256
 * (safety_checks.guest_key), so the same browser can change its answer and its help request can check in.
 */
class SafetyAnswerer
{
    public const SESSION_KEY = 'alerts.guest_key';

    public const OFF_CAMPUS_MESSAGE = 'You seem to be outside the campus. Only people on campus can answer this alert. If you need help, call the emergency numbers.';

    /**
     * The account, or the guest's key hash (made on the first answer).
     */
    public static function from(Request $request): User|string
    {
        if ($user = $request->user()) {
            return $user;
        }

        $session = $request->session();
        if (! is_string($session->get(self::SESSION_KEY))) {
            $session->put(self::SESSION_KEY, Str::random(40));
        }

        return hash('sha256', $session->get(self::SESSION_KEY));
    }

    /**
     * The same, without making a key: null for a guest who hasn't answered yet (the view composer, every page).
     */
    public static function existing(Request $request): User|string|null
    {
        if ($user = $request->user()) {
            return $user;
        }

        $key = $request->hasSession() ? $request->session()->get(self::SESSION_KEY) : null;

        return is_string($key) ? hash('sha256', $key) : null;
    }

    /**
     * A guest whose browser puts them clearly outside the campus can't answer (pranks from outside). A guest who
     * shares no location is let through: someone in danger is never stuck on a denied permission.
     *
     * @param  array{latitude: float, longitude: float, accuracy: float|null}|null  $location
     */
    public static function offCampusRefusal(User|string $who, ?array $location): ?string
    {
        if (! is_string($who) || $location === null) {
            return null;
        }

        return app(CampusMap::class)->isOffCampus($location['latitude'], $location['longitude']) ? self::OFF_CAMPUS_MESSAGE : null;
    }
}
