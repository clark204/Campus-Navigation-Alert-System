// Admin > Overview (admin/dashboard-page): the last two weeks as a road the student walks to today (admin/overview-road) and
// where people go on the campus map (admin/overview-places). Pointing at a day, or tapping it, shows it under the road.
// Live updates (live-page.js) swap in what is inside both parts: they are set up again then, on the same day and without
// another walk.
import { createRoadWalk } from './campus-walk/student.js';
import { initPlacesMap } from './places-map.js';

const STRIDES = 27;

/** Runs `start` now, and again each time a live update puts something new in `region`. */
function onEachUpdate(region, start) {
    start();
    new MutationObserver(start).observe(region, { childList: true });
}

export function initOverview(road, places) {
    const all = (name) => [...road.querySelectorAll(`[data-road-${name}]`)];
    let chosen = null;
    let arrived = false;

    const show = (date) => {
        if (!all('day').some((day) => day.dataset.roadDay === date)) return; // two weeks ago, and gone since
        chosen = date;
        for (const day of all('day')) day.setAttribute('aria-pressed', String(day.dataset.roadDay === date));
        for (const detail of all('detail')) detail.hidden = detail.dataset.roadDetail !== date;
    };
    const dayOf = (event) => event.target.closest('[data-road-day]')?.dataset.roadDay;
    road.addEventListener('pointerover', (event) => event.pointerType === 'mouse' && show(dayOf(event)));
    road.addEventListener('focusin', (event) => show(dayOf(event)));
    road.addEventListener('click', (event) => show(dayOf(event)));

    onEachUpdate(road, () => {
        if (chosen) show(chosen);
        const [track] = all('track');
        const walkTo = createRoadWalk(track.querySelector('[data-road-walker] svg'), {
            stride: 1 / STRIDES,
            from: arrived ? 1 : 0,
            place: (spot) => track.style.setProperty('--now', spot),
        });
        arrived = true;
        walkTo(1);
    });

    onEachUpdate(places, () => initPlacesMap(places.querySelector('[data-map-url]')));
}
