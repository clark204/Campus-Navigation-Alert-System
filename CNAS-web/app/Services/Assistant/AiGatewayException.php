<?php

namespace App\Services\Assistant;

use RuntimeException;

/**
 * The AI gateway could not answer. `reason` is a short code for the log (never the payload or the key); the message
 * is safe to show to the person asking.
 */
class AiGatewayException extends RuntimeException
{
    public const MESSAGE = 'Ask TCC NAV can’t answer right now. Please try again in a moment, or use Help & contact.';

    public function __construct(public readonly string $reason)
    {
        parent::__construct(self::MESSAGE);
    }
}
