<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateMobileAppRequest;
use App\Services\MobileApp;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Log;

/**
 * Settings → Mobile app: the APK link behind "Get the TCC NAV app" (download prompt, footer link, Settings cards).
 */
class MobileAppController extends Controller
{
    public const SAVED_MESSAGE = 'Mobile app settings saved.';

    public function update(UpdateMobileAppRequest $request, MobileApp $mobileApp): RedirectResponse
    {
        $settings = $request->settings();
        $mobileApp->save($settings);

        Log::info('Mobile app settings changed', ['admin_id' => $request->user()->id, ...$settings]);

        $message = $settings['enabled'] ? 'Mobile app settings saved. "Get the TCC NAV app" shows on the site now.' : self::SAVED_MESSAGE.' "Get the TCC NAV app" is hidden.';

        return redirect(SettingsController::tabUrl('mobile-app'))
            ->with('section', 'mobile-app')->with('status', $message);
    }
}
