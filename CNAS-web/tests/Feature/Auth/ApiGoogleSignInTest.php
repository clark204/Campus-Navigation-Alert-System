<?php

namespace Tests\Feature\Auth;

use App\Enums\LoginChannel;
use App\Enums\LoginMethod;
use App\Enums\UserRole;
use App\Models\LoginActivity;
use App\Models\User;
use App\Services\Google\GoogleIdTokenVerifier;
use App\Services\Google\GoogleSignIn;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\PersonalAccessToken;
use OpenSSLAsymmetricKey;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * The app's "Continue with Google" (POST /api/auth/google) and Account → Google account (/api/account/google). The
 * tokens are real RS256 JWTs signed with a test key; Google's key URL is faked to publish that key, so the server's
 * own verification runs for real.
 */
class ApiGoogleSignInTest extends TestCase
{
    use LazilyRefreshDatabase;

    private const WEB_CLIENT = 'web-client.apps.googleusercontent.com';

    private const ANDROID_CLIENT = 'android-client.apps.googleusercontent.com';

    private const GOOGLE_ID = '109876543210987654321';

    private const KEY_ID = 'test-key';

    private static ?OpenSSLAsymmetricKey $googleKey = null;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.google.client_id' => self::WEB_CLIENT,
            'services.google.android_client_ids' => [self::ANDROID_CLIENT],
        ]);

        Http::preventStrayRequests();
        Http::fake([GoogleIdTokenVerifier::KEYS_URL => Http::response(['keys' => [$this->publicJwk(self::googleKey())]], 200, ['Cache-Control' => 'public, max-age=3600'])]);
    }

    private static function googleKey(): OpenSSLAsymmetricKey
    {
        return self::$googleKey ??= self::newKey();
    }

    /**
     * A fresh RSA key. PHP on Windows (Laragon) can't find openssl.cnf by itself: it ships in extras/ssl.
     */
    private static function newKey(): OpenSSLAsymmetricKey
    {
        $options = ['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA];

        return openssl_pkey_new($options) ?: openssl_pkey_new([...$options, 'config' => dirname(PHP_BINARY).'/extras/ssl/openssl.cnf']);
    }

    /**
     * @return array<string, string>
     */
    private function publicJwk(OpenSSLAsymmetricKey $key): array
    {
        $rsa = openssl_pkey_get_details($key)['rsa'];
        $base64Url = fn (string $bytes): string => rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');

        return ['kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'kid' => self::KEY_ID, 'n' => $base64Url($rsa['n']), 'e' => $base64Url($rsa['e'])];
    }

    /**
     * A Google ID token as the app gets it, with $claims changed.
     *
     * @param  array<string, mixed>  $claims
     */
    private function idToken(array $claims = [], ?OpenSSLAsymmetricKey $signedWith = null): string
    {
        return JWT::encode([
            'iss' => 'https://accounts.google.com',
            'aud' => self::WEB_CLIENT,
            'azp' => self::ANDROID_CLIENT,
            'sub' => self::GOOGLE_ID,
            'email' => 'juan@tcc.edu.ph',
            'email_verified' => true,
            'name' => 'Juan Dela Cruz',
            'iat' => now()->timestamp,
            'exp' => now()->addHour()->timestamp,
            ...$claims,
        ], $signedWith ?? self::googleKey(), 'RS256', self::KEY_ID);
    }

    private function signIn(string $idToken): TestResponse
    {
        return $this->postJson(route('api.auth.google'), ['id_token' => $idToken, 'device_name' => 'Honor X7d']);
    }

    private function student(array $attributes = []): User
    {
        return User::factory()->create(['role' => UserRole::Student, 'email' => 'juan@tcc.edu.ph', ...$attributes]);
    }

    public function test_a_linked_google_account_gets_a_token_like_the_password_sign_in(): void
    {
        $student = $this->student(['google_id' => self::GOOGLE_ID, 'email' => 'student@tcc.edu.ph']);

        $response = $this->signIn($this->idToken(['email' => 'juan.personal@gmail.com']))
            ->assertOk()
            ->assertJsonPath('user.id', $student->id)
            ->assertJsonPath('user.google_linked', true);

        $token = PersonalAccessToken::findToken($response->json('token'));
        $this->assertTrue($token->tokenable->is($student));
        $this->assertSame('Honor X7d', $token->name);
        $this->withToken($response->json('token'))->getJson(route('api.me'))->assertOk()->assertJsonPath('id', $student->id);

        $activity = LoginActivity::sole();
        $this->assertSame(LoginChannel::Api, $activity->channel);
        $this->assertSame(LoginMethod::Google, $activity->method);
    }

    public function test_a_verified_google_email_signs_in_and_links_the_account(): void
    {
        $student = $this->student();

        $this->signIn($this->idToken(['email' => 'JUAN@tcc.edu.ph']))->assertOk()->assertJsonPath('user.id', $student->id);

        $this->assertSame(self::GOOGLE_ID, $student->fresh()->google_id);
    }

    public function test_an_android_client_audience_is_accepted(): void
    {
        $this->student(['google_id' => self::GOOGLE_ID]);

        $this->signIn($this->idToken(['aud' => self::ANDROID_CLIENT]))->assertOk();
    }

    public function test_a_google_email_that_google_has_not_verified_is_not_matched_and_nothing_is_created(): void
    {
        $this->student();

        $this->signIn($this->idToken(['email_verified' => false]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token' => GoogleSignIn::NO_ACCOUNT_MESSAGE]);

        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_an_unknown_google_account_gets_the_no_account_message(): void
    {
        $this->signIn($this->idToken(['email' => 'stranger@gmail.com']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token' => GoogleSignIn::NO_ACCOUNT_MESSAGE]);

        $this->assertDatabaseCount('users', 0);
    }

    public function test_an_admin_is_not_matched_by_email(): void
    {
        User::factory()->create(['role' => UserRole::Admin, 'email' => 'juan@tcc.edu.ph']);

        $this->signIn($this->idToken())
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token' => GoogleSignIn::ADMIN_NOT_LINKED_MESSAGE]);
    }

    public function test_an_unverified_tcc_nav_email_is_not_matched(): void
    {
        $this->student(['email_verified_at' => null]);

        $this->signIn($this->idToken())
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token' => GoogleSignIn::EMAIL_NOT_VERIFIED_MESSAGE]);
    }

    /**
     * @return array<string, array{0: array<string, mixed>}>
     */
    public static function invalidClaims(): array
    {
        return [
            'expired' => [['exp' => 1_600_000_000, 'iat' => 1_599_996_400]],
            'another app' => [['aud' => 'someone-else.apps.googleusercontent.com']],
            'not issued by Google' => [['iss' => 'https://evil.example']],
        ];
    }

    /**
     * @param  array<string, mixed>  $claims
     */
    #[DataProvider('invalidClaims')]
    public function test_an_invalid_token_is_refused(array $claims): void
    {
        $this->student(['google_id' => self::GOOGLE_ID]);

        $this->signIn($this->idToken($claims))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token' => GoogleIdTokenVerifier::INVALID_MESSAGE]);

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_a_token_not_signed_by_google_is_refused(): void
    {
        $this->student(['google_id' => self::GOOGLE_ID]);

        $this->signIn($this->idToken(signedWith: self::newKey()))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token' => GoogleIdTokenVerifier::INVALID_MESSAGE]);
    }

    public function test_a_garbage_token_is_refused(): void
    {
        $this->signIn('not-a-token')->assertUnprocessable()->assertJsonValidationErrors(['id_token' => GoogleIdTokenVerifier::INVALID_MESSAGE]);
    }

    public function test_google_sign_in_answers_404_when_it_is_not_set_up(): void
    {
        config(['services.google.client_id' => null]);

        $this->signIn($this->idToken())->assertNotFound();
    }

    public function test_google_sign_in_is_rate_limited_like_the_password_sign_in(): void
    {
        foreach (range(1, 5) as $attempt) {
            $this->signIn('not-a-token')->assertUnprocessable();
        }

        $this->signIn('not-a-token')->assertTooManyRequests();
    }

    public function test_the_app_links_a_google_account_with_a_different_email(): void
    {
        $student = $this->student();

        $this->actingAs($student, 'sanctum')
            ->postJson(route('api.account.google.link'), ['id_token' => $this->idToken(['email' => 'juan.personal@gmail.com'])])
            ->assertOk()
            ->assertJsonPath('message', GoogleSignIn::LINKED_MESSAGE)
            ->assertJsonPath('user.google_linked', true);

        $this->assertSame(self::GOOGLE_ID, $student->fresh()->google_id);
    }

    public function test_the_app_cannot_link_a_google_account_that_belongs_to_another_user(): void
    {
        $this->student(['google_id' => self::GOOGLE_ID]);
        $other = $this->student(['email' => 'maria@tcc.edu.ph']);

        $this->actingAs($other, 'sanctum')
            ->postJson(route('api.account.google.link'), ['id_token' => $this->idToken()])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token' => GoogleSignIn::TAKEN_MESSAGE]);

        $this->assertNull($other->fresh()->google_id);
    }

    public function test_the_app_unlinks_the_google_account(): void
    {
        $student = $this->student(['google_id' => self::GOOGLE_ID]);

        $this->actingAs($student, 'sanctum')
            ->deleteJson(route('api.account.google.unlink'))
            ->assertOk()
            ->assertJsonPath('user.google_linked', false);

        $this->assertNull($student->fresh()->google_id);
    }
}
