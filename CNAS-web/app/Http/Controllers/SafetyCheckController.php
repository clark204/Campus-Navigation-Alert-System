<?php

namespace App\Http\Controllers;

use App\Http\Requests\MarkSafeRequest;
use App\Models\Alert;
use App\Models\SafetyCheck;
use App\Services\SafetyAnswerer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;

/**
 * "I'm safe" from the alarm takeover or the banner, for anyone during an active emergency: accounts, and guests on the
 * website (SafetyAnswerer; refused when their browser puts them outside the campus). An advisory or
 * a warning doesn't ask, so it is refused here too (Alert::safetyCheckRefusal). Also the mobile app's
 * POST /api/alerts/{alert}/safe (Sanctum). "I need help" is NeedHelpController.
 */
class SafetyCheckController extends Controller
{
    public function __invoke(MarkSafeRequest $request, Alert $alert): JsonResponse|RedirectResponse
    {
        if ($refusal = $alert->safetyCheckRefusal()) {
            return $request->expectsJson()
                ? response()->json(['message' => $refusal], 409)
                : back()->withErrors(['safety' => $refusal]);
        }

        $who = SafetyAnswerer::from($request);
        if ($offCampus = SafetyAnswerer::offCampusRefusal($who, $request->location())) {
            return $request->expectsJson()
                ? response()->json(['message' => $offCampus], 422)
                : back()->withErrors(['safety' => $offCampus]);
        }

        SafetyCheck::markSafe($alert, $who, $request->location());

        return $request->expectsJson()
            ? response()->json(['status' => 'safe'])
            : back()->with('status', 'Thanks. The administrators can see that you are safe.');
    }
}
