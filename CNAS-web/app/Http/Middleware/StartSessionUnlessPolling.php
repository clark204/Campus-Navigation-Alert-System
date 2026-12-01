<?php

namespace App\Http\Middleware;

use App\Services\LiveUpdates;
use Illuminate\Contracts\Session\Session;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Symfony\Component\HttpFoundation\Response;

/**
 * Laravel's StartSession (it replaces it in the web group, bootstrap/app.php), except that a live page's poll
 * (LiveUpdates) reads the session but never saves it or sends its cookie again. So a page left open doesn't keep a
 * session alive: SESSION_LIFETIME still counts from the last real request, as before live updates. It also keeps
 * a poll from using up flash messages meant for the next page.
 */
class StartSessionUnlessPolling extends StartSession
{
    /**
     * @param  Request  $request
     */
    protected function saveSession($request): void
    {
        if (! LiveUpdates::isPoll($request)) {
            parent::saveSession($request);
        }
    }

    protected function addCookieToResponse(Response $response, Session $session): void
    {
        if (! LiveUpdates::isPoll(request())) {
            parent::addCookieToResponse($response, $session);
        }
    }
}
