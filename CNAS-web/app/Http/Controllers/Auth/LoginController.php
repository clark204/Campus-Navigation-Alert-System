<?php

namespace App\Http\Controllers\Auth;

use App\Enums\LoginMethod;
use App\Http\Controllers\Controller;
use App\Http\Requests\LoginRequest;
use App\Services\LoginActivityLogger;
use App\Services\LoginService;
use App\Services\SignIns;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\View\View;

class LoginController extends Controller
{
    public function create(): View
    {
        return view('pages.login-page');
    }

    /**
     * Email or school ID and password. Everything after the check is shared with "Continue with Google" (SignIns).
     */
    public function store(LoginRequest $request, LoginService $logins, SignIns $signIns): RedirectResponse
    {
        $user = $logins->attempt($request->string('login')->toString(), $request->string('password')->toString());

        return $signIns->startSession($request, $user, $request->boolean('remember'), LoginMethod::Password);
    }

    public function destroy(Request $request, LoginActivityLogger $activity): RedirectResponse
    {
        $activity->recordWebLogout($request);

        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('landing');
    }
}
