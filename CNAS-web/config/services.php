<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    // The mobile app's alert push (App\Services\ExpoPush). Optional: only when Enhanced push security is on at expo.dev.
    'expo' => [
        'access_token' => env('EXPO_ACCESS_TOKEN'),
    ],

    // "Sign in with Google" (App\Services\GoogleSignIn, docs/registration.md). The Web client signs in on the website
    // (Socialite) and is also the audience of the app's ID tokens; android_client_ids are accepted as audiences too.
    // Empty client_id: the Google buttons are hidden and the routes answer 404.
    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI'),
        'android_client_ids' => array_values(array_filter(array_map('trim', explode(',', (string) env('GOOGLE_ANDROID_CLIENT_IDS', ''))))),
    ],

    // /cron/run (App\Services\WebCron): the secret cron-job.org sends in X-Cron-Token. Empty: the URL answers 404.
    'cron' => [
        'token' => env('CRON_TOKEN'),
    ],

];
