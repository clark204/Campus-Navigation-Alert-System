// "Where people go" on the admin's Overview (admin/overview-places): the campus map with its buildings standing up, a dot on
// each room people start directions to, and the walk there from the Entrance Gate. Pointing at a room in the list, moving
// to it with the keyboard, or tapping the map shows it.
import { addWalk, createCampusMap } from './campus-map.js';
import { campusFrom } from './landing/campus-data.js';
import { nearestPin } from './places-map.js';

/** Starts the map in `root`. Returns refresh(), for when a live update has replaced what is in it. */
export function initOverviewMap(root) {
    const container = root.querySelector('[data-people-map]');
    let ready = null;
    let places = [];
    let show = () => {};

    const start = async () => {
        const { map, data } = await createCampusMap(container, container.dataset.mapUrl, { solid: true });
        const campus = campusFrom(data);
        map.on('click', ({ point }) => show(nearestPin(places.map((place) => ({ place, ...map.project(place.points.at(-1)) })), point)?.place));
        return { campus, walk: addWalk(map, campus) };
    };

    async function fill() {
        const { campus, walk } = await ready;
        for (const { dot } of places) dot.remove();
        places = [];
        for (const row of root.querySelectorAll('[data-place]')) {
            const room = campus.places.find((place) => place.id === row.dataset.place);
            const points = room && campus.routeTo(room)?.points.map(campus.toLngLat);
            if (points) places.push({ row, points, dot: walk.addDot(points.at(-1), true) });
        }

        let shown = null;
        show = (place) => {
            if (!place || place === shown) return;
            for (const { row, dot } of places) for (const el of [row, dot.getElement()]) el.toggleAttribute('data-shown', row === place.row);
            shown = place;
            walk.show(place.points, place.row.querySelector('[data-place-name]').textContent);
        };
        if (places.length) show(places[0]);
        else walk.hide();

        const pointed = (event) => show(places.find(({ row }) => row === event.target.closest('[data-place]')));
        const list = root.querySelector('ul');
        list?.addEventListener('pointerover', (event) => event.pointerType === 'mouse' && pointed(event));
        list?.addEventListener('focusin', pointed);
    }

    return () => {
        // The map itself stays where the person moved it: it goes into the place of the new, empty one.
        const place = root.querySelector('[data-people-map]');
        if (place !== container) place.replaceWith(container);
        ready ??= start();
        fill().catch((error) => {
            console.error('Campus map failed to load', error);
            container.setAttribute('data-failed', '');
        });
    };
}
