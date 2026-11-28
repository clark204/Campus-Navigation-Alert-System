<?php

return [

    /*
    |--------------------------------------------------------------------------
    | CNAS Administrator Contact (defaults)
    |--------------------------------------------------------------------------
    |
    | The admin edits these on /admin/settings (saved in the settings table).
    | These values are only the fallback for a field that was never saved.
    | Read them through App\Services\ContactDetails, not config() directly.
    | The phone is written for people; the tel: link is derived from it.
    |
    */

    'contact' => [
        'email' => 'clarklagumbay0@gmail.com',
        'phone' => '+63 900-000-000',
        'facebook' => 'https://www.facebook.com/tagoloancommunitycollegeofficial',
        'address' => 'Tagoloan, Misamis Oriental, Philippines',
    ],

    /*
    |--------------------------------------------------------------------------
    | Phone Push Tokens
    |--------------------------------------------------------------------------
    |
    | How many new guest phones (a token with no account) one IP address may
    | add a day (Api\PushTokenController). High on purpose: on campus Wi-Fi,
    | every student who installs the app shares one IP, and the app registers
    | as a guest before signing in. It stops a script from filling the table
    | with fake tokens that every alert would then be sent to.
    |
    */

    'push_tokens' => [
        'guest_per_ip_per_day' => 500,
    ],

];
