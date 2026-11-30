<?php

namespace App\Services\Google;

use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Checks a Google ID token from the mobile app (POST /api/auth/google, /api/account/google): Google's signature
 * (its public keys, cached as long as Google allows), the issuer, the audience (our Web client, or one of our Android
 * clients), and that it hasn't expired. Only then is anything in it trusted.
 */
class GoogleIdTokenVerifier
{
    public const KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

    public const INVALID_MESSAGE = 'Google sign-in didn’t work. Please try again.';

    private const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

    private const KEYS_CACHE_KEY = 'google-sign-in:keys';

    /** Seconds of clock difference allowed between Google and this server. */
    private const LEEWAY_SECONDS = 60;

    /**
     * @throws GoogleSignInException when the token is not a valid, current Google ID token for this app.
     */
    public function verify(string $idToken): GoogleIdentity
    {
        $audiences = array_values(array_filter([config('services.google.client_id'), ...config('services.google.android_client_ids', [])]));

        if ($audiences === [] || $idToken === '') {
            throw new GoogleSignInException(self::INVALID_MESSAGE);
        }

        $claims = $this->decode($idToken);

        $valid = in_array($claims['iss'] ?? null, self::ISSUERS, true)
            && in_array($claims['aud'] ?? null, $audiences, true)
            && isset($claims['exp'])
            && filled($claims['sub'] ?? null);

        if (! $valid) {
            throw new GoogleSignInException(self::INVALID_MESSAGE);
        }

        return GoogleIdentity::fromClaims($claims);
    }

    /**
     * The token's claims when Google signed it and it is current. Google rotates its keys: an unknown key id fetches
     * them again once.
     *
     * @return array<string, mixed>
     */
    private function decode(string $idToken): array
    {
        JWT::$leeway = self::LEEWAY_SECONDS;

        foreach ([false, true] as $refresh) {
            try {
                return (array) JWT::decode($idToken, JWK::parseKeySet($this->keys($refresh), 'RS256'));
            } catch (Throwable $exception) {
                if ($refresh || ! str_contains($exception->getMessage(), '"kid"')) {
                    throw new GoogleSignInException(self::INVALID_MESSAGE, previous: $exception);
                }
            }
        }

        throw new GoogleSignInException(self::INVALID_MESSAGE);
    }

    /**
     * Google's public keys (JWKS), cached for the max-age Google sends (an hour when it sends none).
     *
     * @return array{keys: list<array<string, string>>}
     */
    private function keys(bool $refresh): array
    {
        if (! $refresh && is_array($cached = Cache::get(self::KEYS_CACHE_KEY))) {
            return $cached;
        }

        $response = Http::timeout(10)->acceptJson()->get(self::KEYS_URL)->throw();
        $keys = $response->json();

        if (! is_array($keys) || ! isset($keys['keys'])) {
            throw new GoogleSignInException(self::INVALID_MESSAGE);
        }

        preg_match('/max-age=(\d+)/', (string) $response->header('Cache-Control'), $maxAge);
        Cache::put(self::KEYS_CACHE_KEY, $keys, max(60, (int) ($maxAge[1] ?? 3600)));

        return $keys;
    }
}
