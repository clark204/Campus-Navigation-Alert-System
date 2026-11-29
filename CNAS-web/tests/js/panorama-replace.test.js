import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { codeFromFileName, failureMessage, matchFiles, summary, toSend, withStatus } from '../../resources/js/panorama-replace.js';

const POINTS = [
    { code: 'pn1', name: 'Entrance gate' },
    { code: 'pn3', name: 'Main walkway' },
];
const LIMITS = { maxBytes: 40_000_000, tooBig: 'This photo is too big.' };

describe('replace photos: matching files to photo points', () => {
    test('the number in the file name is the code, like panoramas:import', () => {
        assert.equal(codeFromFileName('p3.JPG'), 'pn3');
        assert.equal(codeFromFileName('P03.jpg'), 'pn3');
        assert.equal(codeFromFileName('pn12.jpeg'), 'pn12');
        assert.equal(codeFromFileName('walkway.jpg'), null);
        // The extension's digits don't count.
        assert.equal(codeFromFileName('photo.mp4'), null);
    });

    test('each file replaces its photo point; the rest say why they are skipped', () => {
        const rows = matchFiles(
            [
                { name: 'p1.jpg', size: 100 },
                { name: 'p3.JPG', size: 100 },
                { name: 'p40.jpg', size: 100 },
                { name: 'cover.jpg', size: 100 },
                { name: 'pn3.jpg', size: 100 },
                { name: 'p1 copy 2.jpg', size: 100 },
            ],
            POINTS,
            LIMITS,
        );
        assert.deepEqual(
            rows.map((row) => [row.file, row.code, row.status]),
            [
                ['p1.jpg', 'pn1', 'ready'],
                ['p3.JPG', 'pn3', 'ready'],
                ['p40.jpg', 'pn40', 'skipped'],
                ['cover.jpg', null, 'skipped'],
                ['pn3.jpg', 'pn3', 'skipped'],
                ['p1 copy 2.jpg', 'pn1', 'skipped'],
            ],
        );
        assert.equal(rows[0].photo, 'Entrance gate');
        assert.equal(rows[2].message, 'There is no photo pn40.');
        assert.match(rows[3].message, /no number/i);
        assert.equal(rows[4].message, 'Another file already replaces pn3.');
        assert.deepEqual(toSend(rows).map((row) => row.code), ['pn1', 'pn3']);
    });

    test('a file over the server limit is skipped before it is sent', () => {
        const [row] = matchFiles([{ name: 'p1.jpg', size: 50_000_000 }], POINTS, LIMITS);
        assert.equal(row.status, 'skipped');
        assert.equal(row.message, 'This photo is too big.');
    });
});

describe('replace photos: progress and errors', () => {
    test('rows follow each upload and the summary counts them', () => {
        let rows = matchFiles([{ name: 'p1.jpg', size: 1 }, { name: 'p3.jpg', size: 1 }, { name: 'x.jpg', size: 1 }], POINTS, LIMITS);
        rows = withStatus(rows, 0, 'replaced');
        rows = withStatus(rows, 1, 'failed', 'Bad photo.');
        assert.equal(rows[1].message, 'Bad photo.');
        assert.equal(summary(rows), '1 replaced, 1 failed, 1 skipped.');
        assert.equal(summary([]), '');
    });

    test("the server's own validation message is shown", () => {
        assert.equal(failureMessage(422, { errors: { photo: ['Choose a full 360° photo.'] } }), 'Choose a full 360° photo.');
        assert.match(failureMessage(413, null), /too big/);
        assert.match(failureMessage(419, null), /session expired/i);
        assert.match(failureMessage(500, null), /error 500/);
    });
});
