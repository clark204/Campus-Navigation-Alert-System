<?php

namespace Tests\Feature\Auth;

use App\Enums\LoginChannel;
use App\Enums\LoginMethod;
use App\Enums\UserRole;
use App\Models\LoginActivity;
use App\Models\User;
use App\Services\Google\GoogleSignIn;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Laravel\Socialite\Two\User as SocialiteUser;
use Mockery;
use Tests\TestCase;

/**
 * "Continue with Google" on the website and Settings → Google account (Auth\GoogleController). Socialite's Google
 * provider is mocked: it is what talks to Google.
 */
class GoogleSignInTest extends TestCase
{
    use LazilyRefreshDatabase;

    private const GOOGLE_ID = '109876543210987654321';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.google.client_id' => 'web-client.apps.googleusercontent.com',
            'services.google.client_secret' => 'web-secret',
            'services.google.redirect' => 'http://localhost/auth/google/callback',
        ]);
    }

    /**
     * Google answers the callback as this Google account.
     */
    private function googleSignsInAs(string $email, bool $emailVerified = true, string $id = self::GOOGLE_ID): void
    {
        $googleUser = (new SocialiteUser)
            ->setRaw(['sub' => $id, 'email' => $email, 'email_verified' => $emailVerified, 'name' => 'Juan Dela Cruz'])
            ->map(['id' => $id, 'email' => $email, 'name' => 'Juan Dela Cruz']);

        $provider = Mockery::mock(GoogleProvider::class);
        $provider->shouldReceive('scopes')->andReturnSelf();
        $provider->shouldReceive('with')->andReturnSelf();
        $provider->shouldReceive('user')->andReturn($googleUser);
        Socialite::shouldReceive('driver')->with('google')->andReturn($provider);
    }

    private function returnFromGoogle(string $intent = 'login'): TestResponse
    {
        return $this->withSession(['google.intent' => $intent])->get(route('google.callback', ['state' => 'state', 'code' => 'code']));
    }

    private function student(array $attributes = []): User
    {
        return User::factory()->create(['role' => UserRole::Student, 'email' => 'juan@tcc.edu.ph', ...$attributes]);
    }

    public function test_the_sign_in_page_shows_continue_with_google_only_when_it_is_set_up(): void
    {
        $this->get(route('login'))->assertOk()->assertSee('Continue with Google')->assertSee(route('google.redirect'));

        config(['services.google.client_secret' => null]);

        $this->get(route('login'))->assertOk()->assertDontSee('Continue with Google');
        $this->get(route('google.redirect'))->assertNotFound();
    }

    public function test_the_register_page_has_no_google_button(): void
    {
        $this->get(route('register'))->assertOk()->assertDontSee('Continue with Google');
    }

    public function test_continue_with_google_goes_to_googles_account_chooser_with_a_state(): void
    {
        $response = $this->get(route('google.redirect'));

        $location = $response->assertRedirect()->headers->get('Location');
        $this->assertStringStartsWith('https://accounts.google.com/o/oauth2/auth?', $location);
        parse_str(parse_url($location, PHP_URL_QUERY), $query);
        $this->assertSame('web-client.apps.googleusercontent.com', $query['client_id']);
        $this->assertSame('select_account', $query['prompt']);
        $this->assertEqualsCanonicalizing(['openid', 'email', 'profile'], explode(' ', $query['scope']));
        $this->assertSame(session('state'), $query['state']);
        $this->assertSame('login', session('google.intent'));
    }

    public function test_a_callback_whose_state_does_not_match_is_refused(): void
    {
        $this->student(['google_id' => self::GOOGLE_ID]);

        $this->withSession(['state' => 'the-real-state', 'google.intent' => 'login'])
            ->get(route('google.callback', ['state' => 'a-forged-state', 'code' => 'code']))
            ->assertRedirect(route('login'))
            ->assertSessionHas('warning', 'That Google sign-in expired. Please try again.');

        $this->assertGuest();
    }

    public function test_cancelling_at_google_comes_back_with_a_toast(): void
    {
        $this->withSession(['google.intent' => 'login'])
            ->get(route('google.callback', ['error' => 'access_denied']))
            ->assertRedirect(route('login'))
            ->assertSessionHas('warning', 'Google sign-in was cancelled.');

        $this->assertGuest();
    }

    public function test_a_linked_google_account_signs_in_and_is_recorded_as_a_google_sign_in(): void
    {
        $student = $this->student(['google_id' => self::GOOGLE_ID, 'email' => 'student@tcc.edu.ph']);
        $this->googleSignsInAs('someone.else@gmail.com');

        $this->returnFromGoogle()->assertRedirect(route('student.dashboard'));

        $this->assertAuthenticatedAs($student);
        $activity = LoginActivity::sole();
        $this->assertSame(LoginChannel::Web, $activity->channel);
        $this->assertSame(LoginMethod::Google, $activity->method);
    }

    public function test_a_verified_google_email_matches_the_account_email_in_any_case_and_links_it(): void
    {
        $student = $this->student();
        $this->freezeSecond();
        $this->googleSignsInAs('Juan@TCC.edu.PH');

        $this->returnFromGoogle()->assertRedirect(route('student.dashboard'));

        $this->assertAuthenticatedAs($student);
        $student->refresh();
        $this->assertSame(self::GOOGLE_ID, $student->google_id);
        $this->assertTrue($student->google_linked_at->eq(now()));
    }

    public function test_a_google_email_that_google_has_not_verified_is_not_matched(): void
    {
        $student = $this->student();
        $this->googleSignsInAs('juan@tcc.edu.ph', emailVerified: false);

        $this->returnFromGoogle()
            ->assertRedirect(route('login'))
            ->assertSessionHas('warning', GoogleSignIn::NO_ACCOUNT_MESSAGE);

        $this->assertGuest();
        $this->assertNull($student->fresh()->google_id);
    }

    public function test_a_google_account_with_no_tcc_nav_account_creates_nothing(): void
    {
        $this->student();
        $this->googleSignsInAs('stranger@gmail.com');

        $this->returnFromGoogle()
            ->assertRedirect(route('login'))
            ->assertSessionHas('warning', GoogleSignIn::NO_ACCOUNT_MESSAGE);

        $this->assertGuest();
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('login_activities', 0);
    }

    public function test_an_account_whose_tcc_nav_email_is_not_verified_is_not_matched_by_email(): void
    {
        $student = $this->student(['email_verified_at' => null]);
        $this->googleSignsInAs('juan@tcc.edu.ph');

        $this->returnFromGoogle()
            ->assertRedirect(route('login'))
            ->assertSessionHas('warning', GoogleSignIn::EMAIL_NOT_VERIFIED_MESSAGE);

        $this->assertGuest();
        $this->assertNull($student->fresh()->google_id);
    }

    public function test_a_linked_account_with_an_unverified_email_signs_in_to_verify_it_like_a_password_sign_in(): void
    {
        $student = $this->student(['email_verified_at' => null, 'google_id' => self::GOOGLE_ID]);
        $this->googleSignsInAs('juan@gmail.com');

        $this->returnFromGoogle()->assertRedirect(route('email.verify'));

        $this->assertAuthenticatedAs($student);
    }

    public function test_a_temporary_password_still_has_to_be_replaced_after_a_google_sign_in(): void
    {
        $student = $this->student(['google_id' => self::GOOGLE_ID]);
        $student->forceFill(['must_change_password' => true])->save();
        $this->googleSignsInAs('juan@gmail.com');

        $this->returnFromGoogle()->assertRedirect(route('password.change'));
    }

    public function test_an_admin_is_never_matched_by_email(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin, 'email' => 'admin@tcc.edu.ph']);
        $this->googleSignsInAs('admin@tcc.edu.ph');

        $this->returnFromGoogle()
            ->assertRedirect(route('login'))
            ->assertSessionHas('warning', GoogleSignIn::ADMIN_NOT_LINKED_MESSAGE);

        $this->assertGuest();
        $this->assertNull($admin->fresh()->google_id);
    }

    public function test_an_admin_signs_in_with_a_google_account_they_linked(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin, 'google_id' => self::GOOGLE_ID]);
        $this->googleSignsInAs('admin.personal@gmail.com');

        $this->returnFromGoogle()->assertRedirect(route('admin.dashboard'));

        $this->assertAuthenticatedAs($admin);
    }

    public function test_linking_starts_at_google_and_stores_the_google_account_even_with_a_different_email(): void
    {
        $student = $this->student();

        $this->actingAs($student)->post(route('google.link'))->assertRedirect();
        $this->assertSame('link', session('google.intent'));

        $this->googleSignsInAs('juan.personal@gmail.com');
        $this->returnFromGoogle('link')
            ->assertRedirect($student->settingsUrl('my-account'))
            ->assertSessionHas('status', GoogleSignIn::LINKED_MESSAGE);

        $this->assertSame(self::GOOGLE_ID, $student->fresh()->google_id);
    }

    public function test_a_google_account_linked_to_another_user_cannot_be_linked_again(): void
    {
        $owner = $this->student(['google_id' => self::GOOGLE_ID]);
        $other = $this->student(['email' => 'maria@tcc.edu.ph']);
        $this->googleSignsInAs('juan@gmail.com');

        $this->actingAs($other)->returnFromGoogle('link')
            ->assertRedirect($other->settingsUrl('my-account'))
            ->assertSessionHas('error', GoogleSignIn::TAKEN_MESSAGE);

        $this->assertNull($other->fresh()->google_id);
        $this->assertSame(self::GOOGLE_ID, $owner->fresh()->google_id);
    }

    public function test_unlinking_removes_the_google_account(): void
    {
        $student = $this->student(['google_id' => self::GOOGLE_ID, 'google_linked_at' => now()]);

        $this->actingAs($student)->delete(route('google.unlink'))
            ->assertRedirect($student->settingsUrl('my-account'))
            ->assertSessionHas('status', GoogleSignIn::UNLINKED_MESSAGE);

        $student->refresh();
        $this->assertNull($student->google_id);
        $this->assertNull($student->google_linked_at);
    }

    public function test_an_account_without_a_password_cannot_unlink_google(): void
    {
        $student = $this->student(['google_id' => self::GOOGLE_ID]);
        // The column is NOT NULL and the "hashed" cast would hash an empty string, so write it directly.
        DB::table('users')->where('id', $student->id)->update(['password' => '']);

        $this->actingAs($student->fresh())->delete(route('google.unlink'))
            ->assertSessionHas('error', GoogleSignIn::NEEDS_PASSWORD_MESSAGE);

        $this->assertSame(self::GOOGLE_ID, $student->fresh()->google_id);
    }

    public function test_settings_show_the_google_account_state(): void
    {
        $student = $this->student();

        $this->actingAs($student)->get($student->settingsUrl('my-account'))->assertOk()->assertSee('Not linked')->assertSee('Link Google');

        $student->forceFill(['google_id' => self::GOOGLE_ID, 'google_linked_at' => now()])->save();

        $this->actingAs($student)->get($student->settingsUrl('my-account'))->assertOk()->assertSee('Linked')->assertSee('Unlink');
    }
}
