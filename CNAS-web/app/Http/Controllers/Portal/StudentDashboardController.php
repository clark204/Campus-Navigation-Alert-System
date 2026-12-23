<?php

namespace App\Http\Controllers\Portal;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Services\ClassSchedules;
use Illuminate\Http\Request;
use Illuminate\View\View;

/**
 * The student portal's Home: the shared portal dashboard plus the student's day line and week.
 */
class StudentDashboardController extends Controller
{
    public function __invoke(Request $request, ClassSchedules $schedules): View
    {
        return view('portal.dashboard-page', [
            'role' => UserRole::Student,
            ...$schedules->home($schedules->forUser($request->user()), now()),
        ]);
    }
}
