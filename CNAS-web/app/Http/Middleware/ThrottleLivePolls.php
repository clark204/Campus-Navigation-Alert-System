<?php

namespace App\Http\Middleware;

use App\Services\LiveUpdates;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\Response;

/**
 * Live pages poll every 15 s (LiveUpdates). Poll requests get their own limit, per signed-in user across all their tabs
 * (per IP when signed out), so they never use up a page's or a form's normal limits. Over it: 429 with Retry-After, and
 * the browser waits longer (live-poll.js). Other requests pass straight through.
 */
class ThrottleLivePolls
{
    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        if (! LiveUpdates::isPoll($request)) {
            return $next($request);
        }

        $key = 'live-poll:'.($request->user()?->getAuthIdentifier() ?? $request->ip());
        if (RateLimiter::tooManyAttempts($key, LiveUpdates::POLLS_PER_MINUTE)) {
            return response('', 429, ['Retry-After' => RateLimiter::availableIn($key), 'Cache-Control' => 'no-store']);
        }
        RateLimiter::hit($key, 60);

        return $next($request);
    }
}
