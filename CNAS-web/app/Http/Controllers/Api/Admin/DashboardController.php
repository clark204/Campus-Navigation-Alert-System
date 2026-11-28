<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AcademicTerm;
use App\Services\AdminAnalytics;
use App\Services\SystemStatus;
use Illuminate\Http\JsonResponse;

/**
 * GET /api/admin/dashboard: the app's admin dashboard, the same numbers as the website's (AdminAnalytics), plus the
 * academic term warning (AcademicTerm::warning).
 */
class DashboardController extends Controller
{
    public function __invoke(AdminAnalytics $analytics, SystemStatus $status): JsonResponse
    {
        $jobs = $status->backgroundJobs();

        return response()->json([
            ...$analytics->summary(),
            'term_warning' => AcademicTerm::warning(),
            // Only while "Background jobs" is red: the summary (counts only), like the website's dashboard.
            'jobs_warning' => $jobs->ok ? null : $jobs->summary,
        ])->header('Cache-Control', 'no-store');
    }
}
