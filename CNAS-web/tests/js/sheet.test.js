import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dragOffset, settleOpen, sheetSummary, toggleLabel } from '../../resources/js/navigation/sheet.js';

describe('/navigate bottom sheet: where a drag settles', () => {
    const closedOffset = 400;

    test('a slow drag settles on the nearer state', () => {
        assert.equal(settleOpen({ wasOpen: true, dy: 150, closedOffset }), true);
        assert.equal(settleOpen({ wasOpen: true, dy: 250, closedOffset }), false);
        assert.equal(settleOpen({ wasOpen: false, dy: -150, closedOffset }), false);
        assert.equal(settleOpen({ wasOpen: false, dy: -250, closedOffset }), true);
    });

    test('a flick goes the way it was going, however short', () => {
        assert.equal(settleOpen({ wasOpen: true, dy: 30, velocity: 0.8, closedOffset }), false);
        assert.equal(settleOpen({ wasOpen: false, dy: -30, velocity: -0.8, closedOffset }), true);
    });

    test('dragging past either end stops there', () => {
        assert.equal(dragOffset({ wasOpen: true, dy: -80, closedOffset }), 0);
        assert.equal(dragOffset({ wasOpen: false, dy: 80, closedOffset }), 400);
        assert.equal(dragOffset({ wasOpen: true, dy: 120, closedOffset }), 120);
        assert.equal(settleOpen({ wasOpen: true, dy: -300, closedOffset }), true);
    });
});

describe('/navigate bottom sheet: the summary line of a closed sheet', () => {
    test('planning shows "Where to?" until a route is picked', () => {
        assert.equal(sheetSummary({ panel: 'plan' }), 'Where to?');
        assert.equal(sheetSummary({ panel: 'plan', start: 'Entrance Gate' }), 'Where to?');
        assert.equal(sheetSummary({ panel: 'plan', start: 'Entrance Gate', destination: 'Library' }), 'Entrance Gate → Library');
        assert.equal(sheetSummary({ panel: 'plan', destination: 'Library' }), 'To Library');
    });

    test('walking shows the next turn; emergency and arrival their headings', () => {
        assert.equal(sheetSummary({ panel: 'nav', distance: '20 m', instruction: 'Turn left' }), '20 m · Turn left');
        assert.equal(sheetSummary({ panel: 'nav' }), 'Directions');
        assert.equal(sheetSummary({ panel: 'emergency' }), 'Get to the evacuation area');
        assert.equal(sheetSummary({ panel: 'arrived', arrived: 'You have arrived at the Library' }), 'You have arrived at the Library');
    });

    test('the handle says what a tap does', () => {
        assert.equal(toggleLabel(true), 'Hide directions panel');
        assert.equal(toggleLabel(false), 'Show directions panel');
    });
});
