<?php

/*
 * Which proxies may tell the app the visitor's real IP address and that the page was opened over https
 * (X-Forwarded-For, X-Forwarded-Proto, X-Forwarded-Host). Laravel's TrustProxies middleware reads this.
 *
 * TRUSTED_PROXIES:
 * - empty: no proxy (the web server itself answers visitors). Nothing in X-Forwarded-* is believed.
 * - REMOTE_ADDR: one proxy in front of the app (the usual shared hosting setup), whatever its address.
 * - a list such as 10.0.0.5,10.0.0.6 or 173.245.48.0/20: only those addresses (a CDN like Cloudflare in front).
 * - * (the default, for local tunnels like ngrok or trycloudflare): every address. Never in production: a visitor
 *   could fake their IP address and get around the sign-in and sign-up limits.
 *
 * Admin > Settings > System status ("Visitor IP addresses") says which one the server needs. docs/deploy-checklist.md.
 */
return [
    'proxies' => env('TRUSTED_PROXIES', '*') ?: null,
];
