<?php

namespace App\Http\Controllers\Portal;

use App\Http\Controllers\Controller;
use App\Models\ConcernReply;
use App\Models\EmergencyContact;
use App\Notifications\ConcernReplied;
use App\Services\LiveUpdates;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\View\View;

/**
 * Portal "Help & contact" (students and faculty): send a concern to Admin > Concerns, see the status of the ones
 * already sent with the administrator's replies, and the administrator's contact details and emergency numbers.
 */
class HelpController extends Controller
{
    /** The user's own concerns listed under "Your messages", newest first. */
    public const RECENT_CONCERNS = 5;

    /**
     * Live (LiveUpdates): the administrator's replies and status changes on "Your messages" show without a reload.
     */
    public function __invoke(Request $request, LiveUpdates $live): View|Response
    {
        $user = $request->user();

        // The replies are on this page now, so their bell notifications are read (a poll that brings a new one too).
        $user->unreadNotifications()->where('type', ConcernReplied::class)->update(['read_at' => now()]);

        $unchanged = $live->watch($request, [
            ...LiveUpdates::table($user->concerns()),
            ...LiveUpdates::table(ConcernReply::query()->whereIn('concern_id', $user->concerns()->select('id')), 'id'),
        ]);
        if ($unchanged) {
            return $unchanged;
        }

        $concerns = $user->concerns()->with('replies')->latest()->latest('id')->limit(self::RECENT_CONCERNS)->get();

        return view('portal.help-page', [
            'role' => $user->role->portal(),
            'user' => $user,
            'concerns' => $concerns,
            'emergencyContacts' => EmergencyContact::listed(),
        ]);
    }
}
