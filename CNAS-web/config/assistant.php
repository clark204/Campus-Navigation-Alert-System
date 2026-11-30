<?php

return [

    /*
    |--------------------------------------------------------------------------
    | "Ask TCC NAV" (docs/assistant.md)
    |--------------------------------------------------------------------------
    |
    | The portal assistant for students, faculty and staff (web and the app).
    | Off by default: while ASSISTANT_ENABLED is false the button, the app's
    | Ask tab and every /assistant and /api/assistant route are gone (404).
    |
    | The key is only read by App\Services\Assistant\AiGateway, on the server.
    | It is never sent to a browser or the app, and never logged.
    |
    */

    'enabled' => (bool) env('ASSISTANT_ENABLED', false),

    'gateway' => [
        'url' => env('ASSISTANT_GATEWAY_URL', 'https://apicloud.repohive.com/api/ai/chat'),
        'key' => env('CLIENT_AI_API_KEY'),
        // Seconds before a call to the gateway gives up (each message makes up to two calls).
        'timeout' => (int) env('ASSISTANT_TIMEOUT', 25),
    ],

    // Per person, counted on messages sent (clearing the conversation is free).
    'per_minute' => (int) env('ASSISTANT_PER_MINUTE', 5),
    'per_day' => (int) env('ASSISTANT_PER_DAY', 30),

    // Characters in one question.
    'max_length' => 500,

    // Turns (a question and its answer) kept as context, and how long they are kept (encrypted in the cache).
    'history_turns' => 6,
    'history_minutes' => 120,

];
