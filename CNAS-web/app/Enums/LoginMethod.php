<?php

namespace App\Enums;

/**
 * What the user signed in with: their password, or their Google account ("Continue with Google").
 */
enum LoginMethod: string
{
    case Password = 'password';
    case Google = 'google';

    public function label(): string
    {
        return match ($this) {
            self::Password => 'Password',
            self::Google => 'Google',
        };
    }
}
