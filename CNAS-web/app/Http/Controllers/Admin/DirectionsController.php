<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateDirectionsRequest;
use App\Services\DirectionsBetaNote;
use Illuminate\Http\RedirectResponse;

/**
 * Settings → Directions: whether /navigate and the app's navigation screen show the beta note (DirectionsBetaNote).
 */
class DirectionsController extends Controller
{
    public const SHOWN_MESSAGE = 'Saved. Directions show the beta note.';

    public const HIDDEN_MESSAGE = 'Saved. The beta note is hidden.';

    public function update(UpdateDirectionsRequest $request, DirectionsBetaNote $betaNote): RedirectResponse
    {
        $shown = $request->boolean('beta_note');
        $betaNote->save($shown);

        return redirect(SettingsController::tabUrl('directions'))
            ->with('status', $shown ? self::SHOWN_MESSAGE : self::HIDDEN_MESSAGE);
    }
}
