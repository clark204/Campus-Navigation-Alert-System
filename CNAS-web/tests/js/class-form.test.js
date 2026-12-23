import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hoursFor, overlapping, roomMatches, toMinute, toTime } from '../../resources/js/class-form.js';

test('times go to minutes and back', () => {
    assert.equal(toMinute('07:30'), 450);
    assert.equal(toMinute(''), null);
    assert.equal(toTime(450), '07:30');
    assert.equal(toTime(13 * 60), '13:00');
});

test('a class overlaps the others of its day, not one that ends when it starts', () => {
    const classes = [{ day: 'mon', start: 450, end: 540 }, { day: 'mon', start: 540, end: 630 }, { day: 'tue', start: 450, end: 540 }];
    assert.deepEqual(overlapping(classes, { day: 'mon', start: 480, end: 540 }), [classes[0]]);
    assert.deepEqual(overlapping(classes, { day: 'mon', start: 500, end: 600 }), [classes[0], classes[1]]);
    assert.deepEqual(overlapping(classes, { day: 'mon', start: 630, end: 700 }), []);
});

test('the day shows 7 AM to 6 PM, and more when a class needs it', () => {
    assert.deepEqual(hoursFor([]), [420, 1080]);
    assert.deepEqual(hoursFor([{ start: 390, end: 480 }, { start: 1080, end: 1170 }]), [360, 1200]);
});

test('a room is found by any part of its name, with or without the space', () => {
    assert.ok(roomMatches('ComLab 2', 'comlab2'));
    assert.ok(roomMatches('ComLab 2', 'com 2'));
    assert.ok(roomMatches('NEE 201 NEE Building', 'nee 201'));
    assert.ok(roomMatches('ComLab 2', ''));
    assert.ok(!roomMatches('ComLab 2', 'library'));
});
