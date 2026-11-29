// The mobile app (CNAS-mobile, metro.config.js) imports these modules straight from resources/js, so the phone computes
// the same routes, lit walkways and photos on a route as /navigate. They must load without a DOM: no MapLibre, no CSS,
// no window or document at import time, and no imports except each other and single Turf modules.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, test } from 'node:test';

// Paths in resources/js, without ".js".
export const SHARED_MODULES = [
    'navigation/ahead',
    'navigation/constants',
    'navigation/evacuation',
    'navigation/geo',
    'navigation/gps',
    'navigation/graph',
    'navigation/heading',
    'navigation/incident',
    'navigation/instructions',
    'navigation/legs',
    'navigation/motion',
    'navigation/position',
    'navigation/route-panoramas',
    'navigation/router',
    'navigation/sheet',
    'navigation/simulate',
    'navigation/steps',
    'navigation/storage',
    'navigation/street-view',
    'navigation/tracker',
    'navigation/voice',
    'panoramas',
    'photo-links',
];

const folder = new URL('../../resources/js/', import.meta.url);
const importsOf = (name) =>
    [...readFileSync(new URL(`${name}.js`, folder), 'utf8').matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm)].map(
        (match) => match[1] ?? match[2],
    );

// "../photo-links.js" imported by "navigation/street-view" → "photo-links"; null for a package.
const resolve = (name, specifier) => (specifier.startsWith('.') ? posix.join(posix.dirname(name), specifier).replace(/\.js$/, '') : null);

describe('modules shared with the mobile app', () => {
    test('import only each other and single Turf modules', () => {
        for (const name of SHARED_MODULES) {
            for (const specifier of importsOf(name)) {
                const local = resolve(name, specifier);
                const allowed = local !== null ? SHARED_MODULES.includes(local) : /^@turf\/[\w-]+$/.test(specifier) && specifier !== '@turf/turf';
                assert.ok(allowed, `${name}.js imports "${specifier}", which the mobile app can't load`);
            }
        }
    });

    test('load without a DOM', async () => {
        assert.equal(typeof globalThis.window, 'undefined');
        assert.equal(typeof globalThis.document, 'undefined');
        for (const name of SHARED_MODULES) {
            await assert.doesNotReject(import(new URL(`${name}.js`, folder)), `${name}.js failed to load without a DOM`);
        }
    });
});
