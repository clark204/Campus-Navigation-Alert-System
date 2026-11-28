<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * A user signed in with a temporary password from the admin (users.must_change_password) replaces it before anything
 * else. Use after `auth`.
 * - Portal pages: go to "Choose a new password" first. Runs before EnsureEmailIsVerified. The same pages stay open as
 *   for an unverified email (routes/web.php).
 * - The app's API (routes/api.php, the whole auth:sanctum group): 403 with API_MESSAGE and `code` CODE, except
 *   /api/me, /api/logout, PUT /api/account/password and "I'm safe" / "I need help" (they use withoutMiddleware).
 *   GET /api/alerts/active is public, so emergencies still reach the person.
 */
class EnsurePasswordIsChanged
{
    public const MESSAGE = 'Choose a new password first.';

    public const API_MESSAGE = 'Set a new password first. You signed in with a temporary password from the administrator.';

    /** What the app looks for to show "Set a new password" (also in UserResource as must_change_password). */
    public const CODE = 'password_change_required';

    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user()?->must_change_password) {
            return $next($request);
        }

        if ($request->is('api/*')) {
            return response()->json(['message' => self::API_MESSAGE, 'code' => self::CODE], 403);
        }

        return $request->expectsJson()
            ? response()->json(['message' => self::MESSAGE], 403)
            : redirect()->route('password.change');
    }
}
