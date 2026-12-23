// Add or edit a class (portal/schedule-form-page): the chosen day beside the form with the classes already on it and this
// one where it would go, the end time that follows the start, and the box that finds a room. The form works without it.
import { clockText } from './day-line.js';

const DAY = 24 * 60;
const STEP = 30; // a tap on the day goes to the nearest half hour
const USUAL_LENGTH = 90;

export const toMinute = (time) => (/^\d\d:\d\d/.test(time) ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null);

export const toTime = (minute) => [Math.floor(minute / 60), minute % 60].map((part) => String(part).padStart(2, '0')).join(':');

/** The classes on that day that this one overlaps. One may start when another ends. */
export const overlapping = (classes, { day, start, end }) => classes.filter((other) => other.day === day && other.start < end && start < other.end);

/** The first and last hour drawn, in minutes: 7 AM to 6 PM, or more when a class needs it. */
export function hoursFor(classes) {
    return [
        Math.floor(Math.min(7 * 60, ...classes.map((c) => c.start)) / 60) * 60,
        Math.ceil(Math.max(18 * 60, ...classes.map((c) => c.end)) / 60) * 60,
    ];
}

/** "comlab2", "ComLab 2" and "2 com" all find ComLab 2. */
export function roomMatches(name, typed) {
    const plain = name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    return typed.toLowerCase().split(/[^\p{L}\p{N}]+/u).every((word) => plain.includes(word));
}

export function initClassForm(form) {
    const classes = JSON.parse(form.dataset.classes);
    const { subject, section, starts_at: starts, ends_at: ends, room_other: otherPlace } = form.elements;
    const lengthButtons = [...form.querySelectorAll('[data-length]')];
    const day = form.querySelector('[data-class-day]');
    const $ = (name) => day.querySelector(`[data-day-${name}]`);
    const hours = $('hours');

    const element = (className, ...lines) => {
        const el = document.createElement('div');
        el.className = className;
        el.append(...lines.map((line) => Object.assign(document.createElement('p'), { textContent: line })));
        return el;
    };
    const place = (el, { start, end }) => {
        el.style.setProperty('--start', start / 60);
        el.style.setProperty('--end', end / 60);
    };
    const mine = element('class-day-new', '', '', '');
    const others = element('class-day-others');
    const lines = element('class-day-lines');
    hours.append(lines, others, mine);

    let length = null;
    let drawnDay = null;
    let drawnHours = '';

    const roomText = () => {
        const room = form.querySelector('[name="room_choice"]:checked');
        if (room?.dataset.roomName) return room.dataset.roomName;
        return room?.value === 'other' ? otherPlace.value.trim() : (room?.parentElement.textContent.trim() ?? '');
    };

    const draw = () => {
        const chosen = form.querySelector('[name="day"]:checked');
        const [start, end] = [toMinute(starts.value), toMinute(ends.value)];
        const timed = start !== null && end !== null && end > start;
        const sameDay = classes.filter((other) => other.day === chosen?.value);

        for (const button of lengthButtons) button.ariaPressed = String(Number(button.dataset.length) === length);

        const [from, to] = hoursFor(timed ? [...classes, { start, end }] : classes);
        if (drawnHours !== `${from}-${to}`) {
            drawnHours = `${from}-${to}`;
            hours.style.setProperty('--from', from / 60);
            hours.style.setProperty('--hours', (to - from) / 60);
            lines.replaceChildren(...Array.from({ length: (to - from) / 60 }, (_, i) => element('', clockText(from + i * 60).replace(':00', ''))));
        }

        if (drawnDay !== chosen?.value) {
            drawnDay = chosen?.value;
            others.replaceChildren(...sameDay.map((other) => {
                const el = element('class-day-other', [other.subject, other.section].filter(Boolean).join(' '), other.time);
                place(el, other);
                return el;
            }));
        }
        $('name').textContent = chosen?.dataset.dayLabel ?? 'Your day';
        $('count').textContent = !chosen ? '' : sameDay.length ? `${sameDay.length} other ${sameDay.length === 1 ? 'class' : 'classes'}` : 'No other classes';
        $('hint').textContent = !chosen ? 'Choose a day to see what is already on it.' : timed ? 'Tap another hour to move the class.' : 'Tap an hour to put the class there.';

        mine.hidden = !timed;
        const clashes = chosen && timed ? overlapping(classes, { day: chosen.value, start, end }) : [];
        mine.toggleAttribute('data-clash', clashes.length > 0);
        if (timed) {
            place(mine, { start, end });
            const [name, time, room] = mine.children;
            name.textContent = [subject.value.trim() || 'This class', section.value.trim()].filter(Boolean).join(' ');
            time.textContent = `${clockText(start)} – ${clockText(end)}`;
            room.textContent = roomText();
        }
        const clash = clashes.length ? `At the same time as ${clashes.map((other) => `${other.subject} (${other.time})`).join(' and ')}. You can still save it.` : '';
        if ($('clash').textContent !== clash) $('clash').textContent = clash;
    };

    // The class keeps its length when its start moves; the end is set on its own by typing it.
    const follow = () => {
        const start = toMinute(starts.value);
        if (start !== null && length && start + length < DAY) ends.value = toTime(start + length);
    };
    const measure = () => {
        const [start, end] = [toMinute(starts.value), toMinute(ends.value)];
        if (start !== null && end !== null) length = end > start ? end - start : null;
    };

    starts.addEventListener('input', follow);
    ends.addEventListener('input', measure);
    for (const button of lengthButtons) {
        button.addEventListener('click', () => {
            length = Number(button.dataset.length);
            follow();
            draw();
            if (!starts.value) starts.focus();
        });
    }
    hours.addEventListener('click', (event) => {
        const box = hours.getBoundingClientRect();
        const [from, to] = drawnHours.split('-').map(Number);
        length ??= USUAL_LENGTH;
        const tapped = from + ((event.clientY - box.top) / box.height) * (to - from);
        const start = Math.max(from, Math.min(Math.floor(tapped / STEP) * STEP, to - length));
        starts.value = toTime(start);
        follow();
        draw();
    });
    form.addEventListener('input', draw);

    const list = form.querySelector('[data-room-list]');
    if (list) initRoomFinder(form.querySelector('[data-room-find]'), list);

    measure();
    draw();
    form.querySelector('[aria-invalid="true"], [aria-describedby="day-error"] input')?.focus();
}

function initRoomFinder(find, list) {
    const buildings = [...list.querySelectorAll('[data-room-building]')].map((building) => ({
        building,
        rooms: [...building.querySelectorAll('label')].map((label) => ({ label, input: label.querySelector('input') })),
    }));
    const none = list.querySelector('[data-room-none]');

    find.addEventListener('input', () => {
        for (const { building, rooms } of buildings) {
            for (const { label, input } of rooms) label.hidden = !roomMatches(`${input.dataset.roomName} ${building.ariaLabel}`, find.value);
            building.hidden = rooms.every(({ label }) => label.hidden);
        }
        none.hidden = buildings.some(({ building }) => !building.hidden);
        list.scrollTop = 0;
    });
    // Enter chooses the first room found instead of sending the form.
    find.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        if (find.value.trim()) list.querySelector('[data-room-building]:not([hidden]) label:not([hidden]) input')?.click();
    });

    const chosen = list.querySelector('input:checked')?.parentElement;
    if (chosen) list.scrollTop += chosen.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2;
}
