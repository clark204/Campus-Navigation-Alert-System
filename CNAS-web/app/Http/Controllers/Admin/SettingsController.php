<?php

namespace App\Http\Controllers\Admin;

use App\Enums\Semester;
use App\Http\Controllers\Controller;
use App\Models\AcademicTerm;
use App\Models\EmergencyContact;
use App\Services\Assistant\AssistantUsage;
use App\Services\ContactDetails;
use App\Services\DirectionsBetaNote;
use App\Services\MobileApp;
use App\Services\SystemStatus;
use Illuminate\Http\Request;
use Illuminate\View\View;

/**
 * Admin "Settings": one page with seven tabs that each save on their own (see docs/settings.md). ?tab= picks the open
 * tab, so a reload or a save comes back to the same tab; resources/js/settings-tabs.js switches tabs without a reload.
 */
class SettingsController extends Controller
{
    /** Tab id (also its panel id and ?tab= value) => label. The first is the default. */
    public const TABS = [
        'contact-details' => 'Contact details',
        'emergency-contacts' => 'Emergency contacts',
        'academic-term' => 'Academic term',
        'directions' => 'Directions',
        'assistant' => 'Ask TCC NAV',
        'mobile-app' => 'Mobile app',
        'my-account' => 'My account',
        'system-status' => 'System status',
    ];

    public function __invoke(Request $request, ContactDetails $contactDetails, MobileApp $mobileApp, SystemStatus $status, DirectionsBetaNote $betaNote, AssistantUsage $assistantUsage): View
    {
        $tab = $request->query('tab');

        return view('admin.settings-page', [
            'tabs' => self::TABS,
            'activeTab' => is_string($tab) && array_key_exists($tab, self::TABS) ? $tab : array_key_first(self::TABS),
            'contact' => $contactDetails->all(),
            'emergencyContacts' => EmergencyContact::ordered(),
            'currentTerm' => AcademicTerm::current(),
            'terms' => AcademicTerm::newestFirst(),
            'semesters' => Semester::cases(),
            'checks' => $status->checks($request),
            'mobileApp' => $mobileApp->settings(),
            'betaNoteShown' => $betaNote->shown(),
            'assistantUsage' => $assistantUsage->summary(),
        ]);
    }

    /**
     * The settings page with one tab open: where each section's form sends the admin back to.
     */
    public static function tabUrl(string $tab): string
    {
        return route('admin.settings', ['tab' => $tab]);
    }
}
