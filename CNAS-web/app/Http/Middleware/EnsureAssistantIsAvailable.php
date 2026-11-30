<?php

namespace App\Http\Middleware;

use App\Services\Assistant\Assistant;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * "Ask TCC NAV" routes exist only while ASSISTANT_ENABLED is true, and only for students, faculty and staff (the
 * admin's tools are Phase 2). Otherwise 404, as if the feature weren't there. Use after `auth`.
 */
class EnsureAssistantIsAvailable
{
    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(Assistant::availableTo($request->user()), 404);

        return $next($request);
    }
}
