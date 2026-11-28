import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { readPlaceCode } from '../../resources/js/navigation/qr.js';

const places = new Set(['r12', 'r3', 'p1']);
const isPlace = (id) => places.has(id);

describe('/navigate Scan QR: reading a code', () => {
    test("a room's door code starts from that room", () => {
        assert.deepEqual(readPlaceCode('https://tcc-mapsafe.online/navigate?from=r12', isPlace), { from: 'r12', to: null });
    });

    test('a code printed from another address (localhost) still works: only the query counts', () => {
        assert.deepEqual(readPlaceCode('http://localhost:8000/navigate?from=r3#map', isPlace), { from: 'r3', to: null });
    });

    test('a code with a destination fills in both', () => {
        assert.deepEqual(readPlaceCode('https://x.test/navigate?from=r12&to=r3', isPlace), { from: 'r12', to: 'r3' });
    });

    test('a bare place id works, like the app', () => {
        assert.deepEqual(readPlaceCode('  p1 ', isPlace), { from: 'p1', to: null });
    });

    test('codes that are not CNAS places are refused', () => {
        assert.equal(readPlaceCode('https://x.test/navigate?from=r999', isPlace), null);
        assert.equal(readPlaceCode('https://www.facebook.com/tcc', isPlace), null);
        assert.equal(readPlaceCode('WIFI:S:campus;T:WPA;P:secret;;', isPlace), null);
        assert.equal(readPlaceCode('https://x.test/?from=%E0%A4%A', isPlace), null);
        assert.equal(readPlaceCode('', isPlace), null);
    });
});
