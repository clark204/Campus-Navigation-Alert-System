<?php

namespace Tests\Feature\Api;

use App\Enums\UserRole;
use App\Models\Concern;
use App\Models\User;
use App\Providers\AppServiceProvider;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route as RoutingRoute;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The app's admin API limits (throttle:admin-api, deploy-review #27): reads loose, changes tighter, and sending an
 * alert, deleting an account and setting a temporary password the tightest. Per account and route.
 */
class AdminApiRateLimitTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin]);
    }

    public function test_every_admin_api_route_is_rate_limited(): void
    {
        $adminRoutes = collect(Route::getRoutes()->getRoutes())
            ->filter(fn (RoutingRoute $route) => preg_match(
                '/^api\.(admin\.|alerts\.(index|form|store|update|resolve|safety)$|alerts\.help\.(respond|helped)$)/',
                (string) $route->getName(),
            ));

        $this->assertGreaterThanOrEqual(36, $adminRoutes->count());
        foreach ($adminRoutes as $route) {
            $this->assertContains('throttle:admin-api', $route->gatherMiddleware(), "{$route->getName()} has no throttle:admin-api");
        }
    }

    public function test_reads_allow_120_a_minute(): void
    {
        $this->freezeSecond();
        Sanctum::actingAs($this->admin());
        [$perMinute] = AppServiceProvider::ADMIN_API_LIMITS['read'];

        for ($i = 0; $i < $perMinute; $i++) {
            $this->getJson(route('api.admin.settings.mobile-app'))->assertOk();
        }

        $this->getJson(route('api.admin.settings.mobile-app'))
            ->assertTooManyRequests()
            ->assertJsonPath('message', 'Too many requests. Please try again in 60 seconds.');

        // Another admin has their own allowance.
        Sanctum::actingAs($this->admin());
        $this->getJson(route('api.admin.settings.mobile-app'))->assertOk();
    }

    public function test_changes_allow_30_a_minute_per_route(): void
    {
        $this->freezeSecond();
        Sanctum::actingAs($this->admin());
        $concern = Concern::factory()->create();
        [$perMinute] = AppServiceProvider::ADMIN_API_LIMITS['write'];

        for ($i = 0; $i < $perMinute; $i++) {
            $this->patchJson(route('api.admin.concerns.reopen', $concern))->assertOk();
        }

        $this->patchJson(route('api.admin.concerns.reopen', $concern))
            ->assertTooManyRequests()
            ->assertJsonPath('message', 'Too many changes. Please try again in 60 seconds.');

        // Other routes, reads and changes alike, are not held up.
        $this->patchJson(route('api.admin.concerns.resolve', $concern))->assertOk();
        $this->getJson(route('api.admin.concerns.index'))->assertOk();
    }

    public function test_changes_allow_300_an_hour_per_route(): void
    {
        Sanctum::actingAs($this->admin());
        $concern = Concern::factory()->create();
        [$perMinute, $perHour] = AppServiceProvider::ADMIN_API_LIMITS['write'];

        for ($sent = 0; $sent < $perHour; $sent += $perMinute) {
            for ($i = 0; $i < $perMinute; $i++) {
                $this->patchJson(route('api.admin.concerns.reopen', $concern))->assertOk();
            }
            $this->travel(1)->minutes();
        }

        $this->patchJson(route('api.admin.concerns.reopen', $concern))->assertTooManyRequests();
    }

    public function test_sending_an_alert_allows_5_a_minute(): void
    {
        $this->freezeSecond();
        Sanctum::actingAs($this->admin());
        [$perMinute] = AppServiceProvider::ADMIN_API_LIMITS['sensitive'];

        for ($i = 0; $i < $perMinute; $i++) {
            $this->postJson(route('api.alerts.store'), [])->assertUnprocessable();
        }

        $this->postJson(route('api.alerts.store'), [])
            ->assertTooManyRequests()
            ->assertJsonPath('message', 'Too many changes. Please try again in 60 seconds.');
    }

    public function test_deleting_accounts_never_holds_up_sending_an_alert(): void
    {
        Sanctum::actingAs($this->admin());
        $student = User::factory()->create(['role' => UserRole::Student]);
        [$perMinute] = AppServiceProvider::ADMIN_API_LIMITS['sensitive'];

        for ($i = 0; $i < $perMinute; $i++) {
            $this->deleteJson(route('api.admin.accounts.destroy', $student), ['confirm_email' => 'wrong@example.com'])->assertUnprocessable();
        }

        $this->deleteJson(route('api.admin.accounts.destroy', $student), ['confirm_email' => $student->email])->assertTooManyRequests();
        $this->assertModelExists($student);

        $this->postJson(route('api.alerts.store'), [])->assertUnprocessable();
    }

    public function test_setting_a_temporary_password_allows_5_a_minute(): void
    {
        Sanctum::actingAs($this->admin());
        $student = User::factory()->create(['role' => UserRole::Student]);
        [$perMinute] = AppServiceProvider::ADMIN_API_LIMITS['sensitive'];

        for ($i = 0; $i < $perMinute; $i++) {
            $this->patchJson(route('api.admin.accounts.password', $student), ['password' => 'x'])->assertUnprocessable();
        }

        $this->patchJson(route('api.admin.accounts.password', $student), ['password' => 'Temporary123'])->assertTooManyRequests();
    }
}
