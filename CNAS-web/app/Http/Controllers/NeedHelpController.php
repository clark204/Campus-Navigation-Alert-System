<?php

namespace App\Http\Controllers;

use App\Http\Requests\NeedHelpRequest;
use App\Jobs\SendAdminReportPush;
use App\Models\Alert;
use App\Models\SafetyCheck;
use App\Services\AdminReport;
use App\Services\SafetyAnswerer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;

/**
 * "I need help" during an active emergency (docs/alerts.md): from the takeover or the banner (web) and the mobile app
 * (POST /api/alerts/{alert}/help). Same rule as "I'm safe" (Alert::safetyCheckRefusal). It replaces an earlier
 * answer, shows first on the admins' live view, and pushes a report to every admin's phone. Guests can ask on the
 * website (SafetyAnswerer), unless their browser puts them outside the campus.
 */
class NeedHelpController extends Controller
{
    /** Not "on the way" yet: that is shown once an admin taps "I'm responding" (HelpPingController::helpState). */
    public const THANKS = 'Sent. The administrators can see your request.';

    public function __invoke(NeedHelpRequest $request, Alert $alert): JsonResponse|RedirectResponse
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

        $check = SafetyCheck::markNeedHelp($alert, $who, $request->validated('note'), $request->location());
        SendAdminReportPush::dispatch(AdminReport::needsHelp($check));

        return $request->expectsJson()
            ? response()->json(['status' => 'need_help', 'message' => self::THANKS, 'help' => HelpPingController::helpState($check)])
            : back()->with('status', self::THANKS);
    }
}
