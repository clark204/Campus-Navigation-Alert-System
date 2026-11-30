<?php

namespace App\Services\Google;

use Laravel\Socialite\Contracts\User as SocialiteUser;

/**
 * Who Google says signed in, after the server checked it: from Socialite's callback (website) or a verified ID token
 * (mobile app). Nothing here comes from the browser or the app directly.
 */
final readonly class GoogleIdentity
{
    /**
     * @param  string  $id  Google's account ID ("sub"): never changes, unlike the email.
     */
    public function __construct(
        public string $id,
        public string $email,
        public bool $emailVerified,
    ) {}

    /**
     * Socialite's Google user (from Google's userinfo endpoint, called by the server with the access token).
     */
    public static function fromSocialite(SocialiteUser $user): self
    {
        $raw = method_exists($user, 'getRaw') ? $user->getRaw() : [];

        return new self(
            id: (string) $user->getId(),
            email: (string) $user->getEmail(),
            emailVerified: self::isTrue($raw['email_verified'] ?? false),
        );
    }

    /**
     * The claims of a verified ID token.
     *
     * @param  array<string, mixed>  $claims
     */
    public static function fromClaims(array $claims): self
    {
        return new self(
            id: (string) ($claims['sub'] ?? ''),
            email: (string) ($claims['email'] ?? ''),
            emailVerified: self::isTrue($claims['email_verified'] ?? false),
        );
    }

    /**
     * Google sends email_verified as a boolean, but some older tokens carry the string "true".
     */
    private static function isTrue(mixed $value): bool
    {
        return $value === true || $value === 'true';
    }
}
