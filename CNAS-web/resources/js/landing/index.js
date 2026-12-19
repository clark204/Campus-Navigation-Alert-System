// The landing page (pages/land-page): the campus drawing, "Where are you going?", the steps to the chosen room, the way
// out in the emergency section and one 360° photo. Everything comes from GET /api/map. Without JavaScript, or when the
// map can't load, the links to /navigate still work.
import { loadMapData } from '../map-data.js';
import { campusFrom, distanceText, placeDetail, walkTime } from './campus-data.js';
import { CampusModel } from './campus-model.js';
import { createLookAround } from './look-around.js';
import { createRoomSearch } from './room-search.js';

// Rooms offered under the search box, and the one shown first. Names that are no longer on the map are skipped.
const POPULAR = ['IT Faculty Office', 'NEE 201', 'ComLab 1', 'DSAS Office'];
const DANGER_ROOM = 'ComLab 4';
// The 360° photo shown, and the way it faces (radians from its center); the first photo when it is gone.
const PHOTO = { id: 'pn9', yaw: 0.15, pitch: 0.2 };

const DAY = {
    ground: '#A9CF8E', groundEdge: '#7FA866', court: '#E4D3B4', evacuation: '#5FAE5A', path: '#FFFDF5', gate: '#F0B429',
    route: '#F0B429', routeEdge: '#581825', wall: '#F3D98B', wallLight: '#FBE7A9', wallDark: '#D9B965', band: '#3A2A2C', window: '#7A5A35',
    roof: '#A8392F', roofChosen: '#F0B429', roofEdge: '#7E241D', tree: '#3F7F4A', treeDark: '#2E6439', shade: 'rgb(40 70 30 / .25)',
};
const EXIT_SIGN = {
    ground: '#157443', groundEdge: '#084526', court: '#2A8355', evacuation: '#F3FFF0', path: '#3C9A67', gate: '#3C9A67',
    route: '#FFFFFF', routeEdge: '#063D20', wall: '#0F6238', wallLight: '#137244', wallDark: '#0B4F2C', band: '#084526', window: '#1B8450',
    roof: '#1C8550', roofChosen: '#F0B429', roofEdge: '#0C5730', tree: '#0E6337', treeDark: '#0A512C', shade: 'rgb(0 0 0 / .2)',
};

const landing = document.querySelector('[data-landing]');
const $ = (selector) => landing.querySelector(selector);
const phone = matchMedia('(max-width: 860px)');

// Keeps a label just above (or below) its spot on the campus, inside the picture.
function pin(el, at, shown, below = false) {
    el.classList.toggle('on', Boolean(shown && at));
    if (!at) return;
    const x = Math.max(8, Math.min(el.parentElement.clientWidth - el.offsetWidth - 8, at[0] - el.offsetWidth / 2));
    const y = below ? at[1] + 12 : Math.max(4, at[1] - el.offsetHeight - 14);
    el.style.transform = `translate(${x}px, ${y}px)`;
}

const directionsTo = (place) => `${landing.dataset.navigateUrl}?${new URLSearchParams({ to: place.id })}`;

function showCampus(campus) {
    const places = campus.places.filter((place) => campus.routeTo(place));
    const named = (name) => places.find((place) => place.name === name);
    const model = new CampusModel($('[data-campus]'), campus, {
        theme: DAY,
        inset: (width) => (phone.matches ? { l: 16, t: 40, r: 16, b: 50 } : { l: Math.min(width * 0.35, 500), t: 100, r: 36, b: 62 }),
        zoom: () => (phone.matches ? 2.1 : 1),
        onFrame: ({ progress, start, end }) => {
            pin($('[data-gate-pin]'), start, progress > 0, true);
            pin($('[data-room-pin]'), end, progress > 0.97);
        },
        onPick: (building) => {
            const room = places.find((place) => place.buildingId === building.id);
            if (room) choose(room);
        },
    });
    const search = createRoomSearch($('[data-room-search]'), { places, onPick: choose });

    const chips = POPULAR.map(named).filter(Boolean).map((place) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.textContent = place.name;
        chip.addEventListener('click', () => choose(place));
        return { chip, place };
    });
    $('[data-popular]').replaceChildren(...chips.map(({ chip }) => chip));

    function choose(place) {
        const route = campus.routeTo(place);
        model.go(route.points, place.buildingId);
        search.set(place);
        for (const name of landing.querySelectorAll('[data-room-name]')) name.textContent = place.name;
        $('[data-trip-info]').textContent = `${distanceText(route.meters)}, ${walkTime(route.meters)}`;
        $('[data-directions]').href = directionsTo(place);
        for (const { chip, place: other } of chips) chip.setAttribute('aria-pressed', String(other === place));
        $('[data-steps]').replaceChildren(...route.steps.map(({ text, at }) => {
            const step = document.createElement('li');
            const distance = document.createElement('small');
            distance.textContent = at ? `${distanceText(at)} from the gate` : campus.gate.name;
            step.append(text, distance);
            return step;
        }));
    }
    $('[data-gate-pin]').textContent = campus.gate.name;
    choose(chips[0]?.place ?? places[0]);

    // The sample schedule: real distances, and each class opens its directions.
    for (const row of landing.querySelectorAll('[data-class-room]')) {
        const place = named(row.dataset.classRoom);
        if (!place) continue;
        row.href = directionsTo(place);
        row.querySelector('[data-class-place]').textContent = `${place.name}, ${placeDetail(place)}`;
        row.querySelector('[data-class-meters]').textContent = distanceText(campus.routeTo(place).meters);
    }

    const danger = named(DANGER_ROOM) ?? places.at(-1);
    const wayOut = campus.wayOutFrom(danger);
    $('[data-exit]').hidden = !wayOut;
    if (!wayOut) return;
    $('[data-danger-pin]').textContent = `Danger near ${danger.name}`;
    new CampusModel($('[data-exit-campus]'), campus, {
        theme: EXIT_SIGN,
        inset: () => ({ l: 16, t: 60, r: 16, b: 40 }),
        onFrame: ({ progress, start, end }) => {
            pin($('[data-danger-pin]'), start, true);
            pin($('[data-exit-pin]'), end, progress > 0.97);
        },
    }).wayOut(wayOut);
}

function showPhoto(panoramas) {
    const figure = $('[data-photo]');
    const hide = () => (figure.hidden = true);
    const photos = panoramas?.features ?? [];
    const chosen = photos.find((photo) => photo.properties.id === PHOTO.id);
    const photo = (chosen ?? photos[0])?.properties;
    if (!photo) return hide();
    createLookAround(figure.querySelector('canvas'), { src: photo.phone ?? photo.image, ...(chosen ? { yaw: PHOTO.yaw, pitch: PHOTO.pitch } : {}), onFail: hide });
}

loadMapData(landing.dataset.mapUrl)
    .then((data) => {
        showCampus(campusFrom(data));
        showPhoto(data.panoramas);
    })
    .catch((error) => {
        console.error('Campus map failed to load', error);
        landing.dataset.failed = '';
    });
