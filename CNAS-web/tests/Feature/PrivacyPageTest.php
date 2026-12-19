<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\AcademicTerm;
use App\Models\DevicePushToken;
use App\Models\LoginActivity;
use App\Models\SafetyCheck;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * /privacy: the public privacy notice (RA 10173), also the privacy policy URL on Google's consent screen.
 */
class PrivacyPageTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array<string, array{UserRole}>
     */
    public static function roles(): array
    {
        return [
            'student' => [UserRole::Student],
            'faculty' => [UserRole::Faculty],
            'staff' => [UserRole::Staff],
            'admin' => [UserRole::Admin],
        ];
    }

    public function test_guests_can_open_the_privacy_page(): void
    {
        $this->get('/privacy')
            ->assertOk()
            ->assertSee('Data Privacy Act of 2012 (RA 10173)')
            ->assertSee('Sign in with Google')
            ->assertSee('https://privacy.gov.ph', false);
    }

    #[DataProvider('roles')]
    public function test_signed_in_users_can_open_it_too(UserRole $role): void
    {
        $this->actingAs(User::factory()->create(['role' => $role]))->get(route('privacy'))->assertOk();
    }

    public function test_someone_who_has_not_verified_their_email_can_open_it(): void
    {
        $user = User::factory()->unverified()->create(['role' => UserRole::Student]);

        $this->actingAs($user)->get(route('privacy'))->assertOk();
    }

    public function test_it_states_the_periods_the_scheduler_really_uses(): void
    {
        $this->get(route('privacy'))->assertSeeInOrder([
            'id="keep"',
            SafetyCheck::RETENTION_DAYS.' days after the alert ends',
            DevicePushToken::GUEST_PRUNE_DAYS.' days',
            LoginActivity::RETENTION_DAYS.' days',
        ], false);
    }

    public function test_the_footer_and_the_register_notice_link_to_it(): void
    {
        // Registration (and its notice) is only open while there is a current term.
        AcademicTerm::factory()->current()->create();
        $link = 'href="'.route('privacy').'"';

        $this->get(route('landing'))->assertSeeInOrder(['<footer id="contact"', $link], false);
        $this->get(route('register'))->assertSeeInOrder(['Data privacy notice', $link, '<footer id="contact"'], false);
    }
}
