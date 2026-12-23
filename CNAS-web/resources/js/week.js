// My schedule / My classes (portal/schedule-page): moves the line at the time it is now and marks the class in progress.
// The server draws both right for the page load. Campus time, whatever the phone's time zone.
import { campusNow } from './day-line.js';

const CHECK_EVERY_MS = 15_000;

export function initWeek(root) {
    const { date } = root.dataset;
    // A phone with a wrong date: leave the page as the server made it.
    if (campusNow().date !== date) return;

    const [from, to] = [Number(root.dataset.from), Number(root.dataset.to)];
    const line = root.querySelector('[data-week-now]');
    const cards = [...root.querySelectorAll('[data-today-class]')];

    const update = () => {
        if (document.hidden) return;
        const now = campusNow();
        if (now.date !== date) {
            location.reload(); // left open overnight
            return;
        }
        if (line) {
            line.hidden = now.minute < from || now.minute > to;
            line.style.setProperty('--now', (now.minute - from) / 60);
        }
        for (const card of cards) {
            card.toggleAttribute('data-now', Number(card.dataset.from) <= now.minute && now.minute < Number(card.dataset.to));
        }
    };
    update();
    setInterval(update, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', update);
}
