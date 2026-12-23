// The day line on the portal Home (portal/day-line): keeps it on time. On opening, the student walks from the start of the
// day to now, then moves along as the minutes pass; the classes change from later to now to done, and the words under the
// line follow ("IT 122 starts in 20 min"). Everything is campus time, whatever the phone's time zone.
import { createRoadWalk } from './campus-walk/student.js';
import { campusFrom, distanceText, walkTime } from './landing/campus-data.js';
import { loadMapData } from './map-data.js';

const CHECK_EVERY_MS = 10_000;
const MINUTES_PER_STRIDE = 22;

const campusTime = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
});

/** The date ("2026-12-21") and the minutes after midnight on campus. */
export function campusNow(date = new Date()) {
    const { year, month, day, hour, minute } = Object.fromEntries(campusTime.formatToParts(date).map(({ type, value }) => [type, value]));
    return { date: `${year}-${month}-${day}`, minute: Number(hour) * 60 + Number(minute) };
}

/** 815 is "1:35 PM". */
export function clockText(minute) {
    const hour = Math.floor(minute / 60) % 24;
    return `${((hour + 11) % 12) + 1}:${String(minute % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** 95 is "1 h 35 min". */
export function waitText(minutes) {
    const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
    return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}

export const stateOf = ({ from, to }, now) => (to <= now ? 'done' : from <= now ? 'now' : 'later');

export const aboutText = (item, now) => ({
    done: `${item.subject} is finished`,
    now: `${item.subject} until ${clockText(item.to)}`,
    later: `${item.subject} starts in ${waitText(item.from - now)}`,
})[stateOf(item, now)];

export function initDayLine(root) {
    // A phone with a wrong date: leave the page as the server made it.
    if (campusNow().date !== root.dataset.date) return;

    const [from, to] = [Number(root.dataset.from), Number(root.dataset.to)];
    const details = root.querySelector('[data-day-details]');
    const clock = root.querySelector('[data-day-clock]');
    const classes = [...root.querySelectorAll('[data-day-class]')].map((button) => ({
        button,
        id: button.dataset.dayClass,
        subject: button.dataset.subject,
        from: Number(button.dataset.from),
        to: Number(button.dataset.to),
        about: details.querySelector(`[data-day-detail="${button.dataset.dayClass}"] [data-day-about]`),
    }));

    const show = (id) => {
        details.querySelectorAll('[data-day-detail]').forEach((detail) => {
            detail.hidden = detail.dataset.dayDetail !== id;
        });
        classes.forEach((item) => item.button.setAttribute('aria-pressed', String(item.id === id)));
    };
    classes.forEach((item) => item.button.addEventListener('click', () => {
        details.ariaLive = 'polite'; // read out what the tap shows, but not every minute that passes
        show(item.id);
    }));

    const walkTo = createRoadWalk(root.querySelector('[data-day-walker] svg'), {
        stride: MINUTES_PER_STRIDE,
        from,
        place: (minute) => {
            root.style.setProperty('--now', Math.max(0, Math.min(1, (minute - from) / (to - from))));
            clock.textContent = clockText(Math.round(minute));
        },
    });

    let last = null;
    let focus = null;
    const update = () => {
        if (document.hidden) return;
        const now = campusNow();
        if (now.date !== root.dataset.date) {
            location.reload(); // left open overnight
            return;
        }
        if (now.minute === last) return;
        last = now.minute;

        details.ariaLive = 'off';
        for (const item of classes) {
            item.button.dataset.state = stateOf(item, last);
            item.about.textContent = aboutText(item, last);
        }
        // A class the user tapped stays open until the next one is up.
        const next = classes.find((item) => item.to > last)?.id ?? 'rest';
        if (classes.length && next !== focus) show(next);
        focus = next;
        walkTo(last);
    };
    update();
    setInterval(update, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', update);

    const walks = [...details.querySelectorAll('[data-day-walk]')];
    if (walks.length) {
        loadMapData(root.dataset.mapUrl)
            .then((data) => {
                const campus = campusFrom(data);
                for (const walk of walks) {
                    const room = campus.places.find((place) => place.id === walk.dataset.dayWalk);
                    const route = room && campus.routeTo(room);
                    if (route) walk.textContent = `${distanceText(route.meters)} from the Entrance Gate, ${walkTime(route.meters)}`;
                }
            })
            .catch((error) => console.error('Campus map failed to load', error));
    }
}
