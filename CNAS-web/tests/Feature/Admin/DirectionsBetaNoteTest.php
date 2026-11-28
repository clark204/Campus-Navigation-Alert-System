<?php

namespace Tests\Feature\Admin;

use App\Enums\UserRole;
use App\Http\Controllers\Admin\DirectionsController;
use App\Models\User;
use App\Services\DirectionsBetaNote;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Settings → Directions: the beta note on /navigate and, through GET /api/map, on the app's navigation screen.
 */
class DirectionsBetaNoteTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin]);
    }

    public function test_a_new_site_shows_the_beta_note_on_navigate_and_in_the_map_api(): void
    {
        $this->get(route('navigate'))->assertOk()->assertSee('data-beta-note', false)
            ->assertSee('directions may be off by a few meters under trees.');

        $this->getJson(route('api.map'))->assertOk()->assertJsonPath('meta.beta_note', DirectionsBetaNote::TEXT);
    }

    public function test_the_admin_can_turn_it_off_and_on_again(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->get(route('admin.settings', ['tab' => 'directions']))
            ->assertOk()->assertSee('Beta note on directions');

        $this->actingAs($admin)->put(route('admin.settings.directions.update'), ['beta_note' => '0'])
            ->assertRedirect(route('admin.settings', ['tab' => 'directions']))
            ->assertSessionHas('status', DirectionsController::HIDDEN_MESSAGE);

        $this->get(route('navigate'))->assertDontSee('data-beta-note', false);
        $this->getJson(route('api.map'))->assertJsonPath('meta.beta_note', null);

        $this->actingAs($admin)->put(route('admin.settings.directions.update'), ['beta_note' => '1'])
            ->assertSessionHas('status', DirectionsController::SHOWN_MESSAGE);

        $this->get(route('navigate'))->assertSee('data-beta-note', false);
    }

    public function test_only_the_admin_can_change_it(): void
    {
        $faculty = User::factory()->create(['role' => UserRole::Faculty]);

        $this->actingAs($faculty)->put(route('admin.settings.directions.update'), ['beta_note' => '0'])->assertForbidden();
        $this->assertTrue(app(DirectionsBetaNote::class)->shown());
    }
}
