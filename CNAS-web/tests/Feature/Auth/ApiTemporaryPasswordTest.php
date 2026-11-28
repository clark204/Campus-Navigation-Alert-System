<?php

namespace Tests\Feature\Auth;

use App\Enums\UserRole;
use App\Http\Middleware\EnsurePasswordIsChanged;
use App\Models\Alert;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route as RoutingRoute;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/**
 * The app with a temporary password from the admin (must_change_password): like the web portal, nothing but the
 * password change until it is replaced, while emergencies still work (docs/registration.md "Password recovery").
 */
class ApiTemporaryPasswordTest extends TestCase
{
    use RefreshDatabase;

    /** The authenticated API routes that stay open during a temporary password. */
    private const OPEN = ['api.me', 'api.logout', 'api.account.password', 'api.alerts.safe', 'api.alerts.help', 'api.alerts.help.ping'];

    private User $student;

    private string $token;

    protected function setUp(): void
    {
        parent::setUp();

        $this->student = User::factory()->create(['role' => UserRole::Student, 'school_id' => '20260001']);
        $this->student->forceFill(['must_change_password' => true])->save();

        $this->token = $this->postJson(route('api.login'), ['login' => '20260001', 'password' => 'password', 'device_name' => 'Pixel'])
            ->assertOk()
            ->assertJsonPath('user.must_change_password', true)
            ->json('token');
    }

    public function test_every_other_authenticated_api_route_waits_for_the_new_password(): void
    {
        $routes = collect(Route::getRoutes()->getRoutes())
            ->filter(fn (RoutingRoute $route) => str_starts_with($route->uri(), 'api/') && in_array('auth:sanctum', $route->gatherMiddleware(), true));

        $this->assertGreaterThan(50, $routes->count());
        foreach ($routes as $route) {
            $applies = in_array(EnsurePasswordIsChanged::class, $route->gatherMiddleware(), true)
                && ! in_array(EnsurePasswordIsChanged::class, $route->excludedMiddleware(), true);

            $this->assertSame(! in_array($route->getName(), self::OPEN, true), $applies, "{$route->getName()}");
        }
    }

    public function test_other_routes_answer_403_with_a_clear_message_until_the_password_is_changed(): void
    {
        $this->withToken($this->token)->getJson(route('api.schedule'))
            ->assertForbidden()
            ->assertExactJson(['message' => EnsurePasswordIsChanged::API_MESSAGE, 'code' => EnsurePasswordIsChanged::CODE]);
        $this->withToken($this->token)->getJson(route('api.places'))->assertForbidden();
        $this->withToken($this->token)->postJson(route('api.email.resend'))->assertForbidden();

        $this->withToken($this->token)->getJson(route('api.me'))->assertOk()->assertJsonPath('must_change_password', true);

        $this->withToken($this->token)->putJson(route('api.account.password'), [
            'current_password' => 'password', 'password' => 'brand-new-pass2', 'password_confirmation' => 'brand-new-pass2',
        ])->assertOk()->assertJsonPath('user.must_change_password', false);

        $this->app['auth']->forgetGuards();
        $this->withToken($this->token)->getJson(route('api.schedule'))->assertOk();
    }

    public function test_emergencies_still_work(): void
    {
        $alert = Alert::factory()->create();

        $this->withToken($this->token)->getJson(route('api.alerts.active'))->assertOk()->assertJsonPath('data.id', $alert->id);
        $this->withToken($this->token)->postJson(route('api.alerts.help', $alert), ['note' => 'Stuck on the 2nd floor'])->assertOk();
        $this->withToken($this->token)->postJson(route('api.alerts.help.ping', $alert))->assertOk();
        $this->withToken($this->token)->postJson(route('api.alerts.safe', $alert))->assertOk()->assertJsonPath('status', 'safe');
    }

    public function test_signing_out_still_works(): void
    {
        $this->withToken($this->token)->postJson(route('api.logout'))->assertNoContent();

        $this->assertSame(0, $this->student->tokens()->count());
    }

    public function test_an_account_without_a_temporary_password_is_not_affected(): void
    {
        $this->student->forceFill(['must_change_password' => false])->save();

        $this->withToken($this->token)->getJson(route('api.schedule'))->assertOk();
    }
}
