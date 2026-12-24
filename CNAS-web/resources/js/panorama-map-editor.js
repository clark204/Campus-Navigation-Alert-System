// Admin > 360° photos > Edit on the map (admin/panoramas-map-page, css/panorama-editor.css): every photo as a dot on the
// campus, and beside it the open photo. A press on a dot opens its photo; only the gold dot, the open one, can be dragged.
// North is set in steps, with a far place or with the walkways drawn on the ground. Nothing is saved until "Save", which
// sends every change in one request; the bar lists the changed photos, each with its own way back.
//
// The state (saved photos, edits, which one is open) is in panorama-drafts.js; the maths of the drawn walkways is in
// panorama-overlay.js. Without the map the photos can still be named, shown and hidden.
import { loadMapData } from './map-data.js';
import { namedBuildings } from './navigation/ahead.js';
import { buildGraph } from './navigation/graph.js';
import { photoPlaceName } from './navigation/street-view.js';
import { changedCodes, createDrafts, discard, floorsOf, hasUnsaved, isChanged, markSaved, move, payloadFor, refusal, select, setFloor, setImage, setName, setNorth, setVisible } from './panorama-drafts.js';
import { guessNorth, inView, nearestWalkBearing, overlayLines, walkSegments } from './panorama-overlay.js';
import { failureMessage } from './panorama-replace.js';
import { nearestDot } from './panoramas-list.js';
import { bearingBetween, distanceBetween, escapeHtml, MIN_SPOT_METERS, normalize, northOffsetFrom, offset, viewBearing, viewCone } from './panoramas.js';
import { walkLinks } from './photo-links.js';
import { showToast } from './toasts.js';

const RADIANS = Math.PI / 180;
const EQUATOR = 40075016; // meters
const [GOLD, MAROON, RED] = ['#F0B429', '#581825', '#B3121B'];
const LOOK_PX = 72;
const ZOOM = 19;
const AFTER_DRAG_MS = 300; // the end of a drag is also a click
const none = { type: 'FeatureCollection', features: [] };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const big = matchMedia('(width >= 64rem)'); // css/panorama-editor.css .edit-small

const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content ?? '';
const coordOf = (draft) => [draft.longitude, draft.latitude];
const say = (title, body) => showToast({ title, body });
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ordinal = (n) => `${n}${['st', 'nd', 'rd'][n - 1] ?? 'th'}`; // floors stop at 10

/** The photos as the link code takes them (walkLinks): the drafts, so the links follow a dot that is moved. */
const pointsOf = (state) => [...state.drafts.values()].map((draft) => ({ id: draft.code, name: draft.name, floor: draft.floor, coord: coordOf(draft), northOffset: draft.north_offset }));

/** The words of the Save button. */
export const saveWords = (count) => (count === 1 ? 'Save this change' : `Save ${count} photos`);

/** The line on the map: which floor, how many photos, and how many people can't see. */
export function floorWords(drafts, floor) {
    const here = drafts.filter((draft) => draft.floor === floor);
    const hidden = here.filter((draft) => !draft.is_visible).length;
    return `${ordinal(floor)} floor, ${here.length} ${here.length === 1 ? 'photo' : 'photos'}${hidden ? `, ${hidden} not shown to users` : ''}`;
}

/** What is drawn on the campus: draw({ photos, open, ways, sight }), look(shape), floor(number). */
function addLayers(map) {
    const add = (id, layers) => {
        map.addSource(id, { type: 'geojson', data: none });
        for (const layer of layers) map.addLayer({ source: id, ...layer });
    };
    const feature = (type, coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type, coordinates } });
    const collection = (features) => ({ type: 'FeatureCollection', features });
    const [shown, changed] = [['get', 'shown'], ['get', 'changed']];
    add('look', [{ id: 'look', type: 'fill', paint: { 'fill-color': GOLD, 'fill-opacity': 0.7, 'fill-outline-color': MAROON } }]);
    add('ways', [{ id: 'ways', type: 'line', layout: { 'line-cap': 'round' }, paint: { 'line-color': MAROON, 'line-width': 2.5, 'line-dasharray': [0.1, 2] } }]);
    add('photos', [
        {
            id: 'photos', type: 'circle',
            paint: {
                'circle-radius': ['interpolate', ['linear'], ['zoom'], 16.5, 3, 18, 5, 20, 8],
                'circle-color': ['case', shown, MAROON, '#fff'],
                'circle-stroke-width': ['case', changed, 4, 1.5],
                'circle-stroke-color': ['case', changed, GOLD, shown, '#fff', MAROON],
            },
        },
        { id: 'open-photo', type: 'circle', filter: ['get', 'open'], paint: { 'circle-radius': 10, 'circle-color': GOLD, 'circle-stroke-color': MAROON, 'circle-stroke-width': 3 } },
    ]);
    const only = (type) => ['==', ['geometry-type'], type];
    add('sight', [
        { id: 'sight', type: 'line', filter: only('LineString'), paint: { 'line-color': RED, 'line-width': 3 } },
        { id: 'sight-end', type: 'circle', filter: only('Point'), paint: { 'circle-radius': 7, 'circle-color': RED, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } },
    ]);
    return {
        draw({ photos, open, ways, sight }) {
            map.getSource('photos').setData(collection(photos.map(({ coord, ...properties }) => feature('Point', coord, properties))));
            map.getSource('ways').setData(collection(ways.map((to) => feature('LineString', [open, to]))));
            map.getSource('sight').setData(sight ? collection([feature('LineString', [open, sight]), feature('Point', sight)]) : none);
        },
        look: (ring) => map.getSource('look').setData(ring ? feature('Polygon', [ring]) : none),
        floor: (number) => map.setFilter('walkways', ['==', ['coalesce', ['get', 'floor'], 1], number]),
    };
}

async function start(root) {
    const part = (name) => root.querySelector(`[data-${name}]`);
    const field = (name) => root.querySelector(`[data-field="${name}"]`);
    const [campus, note, north, saveBar, wrong, overlay, failed] = ['map', 'note', 'north', 'save', 'save-wrong', 'overlay', 'photo-failed'].map(part);
    const initial = JSON.parse(root.dataset.points);
    const back = document.querySelector('[data-back]');
    const listUrl = back.href;

    let state = select(createDrafts(initial), root.dataset.selected);
    let floor = Number(root.dataset.floor) || 1; // the one on the map
    let map = null;
    let layers = null;
    let graph = null;
    let named = [];
    let landmarks = {};
    let links = new Map();
    let viewer = null;
    let yaw = 0; // where the photo is turned to, in its own degrees
    let aim = null; // null, or how north is being set: 'place' or 'walkways'
    let place = null; // the far place that was pressed on the map
    let trial = 0; // the north that is tried with the walkways
    let saving = false;

    const on = () => state.drafts.get(state.selected);
    const codes = [...state.drafts.keys()];
    const link = () => (links = graph ? walkLinks(graph, pointsOf(state), { landmarks }) : links);

    // ---------- On the map.
    const drawDots = () => layers?.draw({
        photos: [...state.drafts.values()].filter((draft) => draft.floor === floor).map((draft) => ({ coord: coordOf(draft), shown: draft.is_visible, changed: isChanged(state, draft.code), open: draft.code === state.selected })),
        open: coordOf(on()),
        ways: on().floor === floor ? (links.get(state.selected) ?? []).map(({ id }) => coordOf(state.drafts.get(id))) : [],
        sight: place,
    });
    // The gold part: which way the photo looks. Not while a far place is lined up, since north is not known then.
    const drawLook = () => {
        const facing = aim === 'walkways' ? trial : on().north_offset;
        if (!layers) return;
        if (facing === null || aim === 'place' || on().floor !== floor) return layers.look(null);
        const { bearing, width } = viewCone(viewBearing(facing, yaw), viewer?.state.hFov ?? 80);
        const coord = coordOf(on());
        const meters = (LOOK_PX * EQUATOR * Math.cos(coord[1] * RADIANS)) / (512 * 2 ** map.getZoom());
        layers.look([coord, ...Array.from({ length: 13 }, (_, i) => offset(coord, bearing + width * (i / 12 - 0.5), meters)), coord]);
    };

    // ---------- On the photo: the walkways near it, drawn on the ground.
    const drawOverlay = () => {
        overlay.replaceChildren();
        if (aim !== 'walkways' || !viewer) return;
        const { clientWidth: width, clientHeight: height } = part('viewer');
        overlay.setAttribute('viewBox', `0 0 ${width} ${height}`);
        const coord = coordOf(on());
        for (const line of overlayLines(coord, walkSegments(graph, coord, on().floor), trial)) {
            let run = [];
            const put = () => {
                if (run.length > 1) {
                    const drawn = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
                    drawn.setAttribute('points', run.map(({ x, y }) => `${x},${y}`).join(' '));
                    overlay.append(drawn);
                }
                run = [];
            };
            for (const point of line) {
                if (inView(point.yaw, yaw)) run.push(viewer.dataHelper.sphericalCoordsToViewerCoords({ yaw: point.yaw * RADIANS, pitch: point.pitch * RADIANS }));
                else put();
            }
            put();
        }
    };

    // ---------- Beside the map.
    const turns = (words) => `<div class="turn" role="group" aria-label="${words}">${[[-5, 'M13 6l-6 6 6 6M18 6l-6 6 6 6'], [-1, 'm15 6-6 6 6 6'], [1, 'm9 6 6 6-6 6'], [5, 'm6 6 6 6-6 6M11 6l6 6-6 6']].map(([by, d]) => `<button type="button" class="bldg-act" data-turn="${by}" aria-label="${Math.abs(by)}° to the ${by < 0 ? 'left' : 'right'}">${icon(d)}</button>`).join('')}</div>`;
    const drawNorth = () => {
        const { north_offset: degrees } = on();
        const isSet = degrees !== null;
        part('fields').hidden = Boolean(aim);
        part('line').hidden = aim !== 'place';
        part('ask').hidden = aim !== 'place' || Boolean(place);
        north.toggleAttribute('data-missing', !aim && !isSet);
        if (!aim) {
            north.innerHTML = `<p><b>${isSet ? 'North is set' : 'North is not set'}</b>${isSet ? 'Turn the photo. The gold part on the map should look the same way.' : 'People can’t see this photo until the map knows which way it looks.'}</p>
                <button type="button" class="${isSet ? 'bldg-act' : 'btn btn-primary'}" data-aim="place" ${map ? '' : 'disabled'}>${isSet ? 'Set again' : 'Set north'}</button>`;
            return;
        }
        const way = (key, name) => `<button type="button" data-aim="${key}" aria-pressed="${aim === key}">${name}</button>`;
        const away = place ? ` <b>${Math.round(distanceBetween(coordOf(on()), place))} m away.</b>` : '';
        north.innerHTML = `<div class="folders" role="group" aria-label="How to set north">${way('place', 'With a far place')}${way('walkways', 'With the walkways')}</div>
            ${aim === 'place'
                ? `<ol class="steps"><li ${place ? 'data-done' : ''}>Press a far place on the map.${away}</li><li>Turn the photo until that place is on the red line.</li></ol>${turns('Turn the photo')}`
                : `<p class="steps">Turn the white lines until they lie on the real walkways.</p>${turns('Turn the white lines')}`}
            <div class="save"><button type="button" class="btn btn-primary" data-set ${viewer && (aim === 'walkways' || place) ? '' : 'disabled'}>${aim === 'place' ? 'It is on the line' : 'They match'}</button><button type="button" class="btn btn-soft" data-stop>Cancel</button></div>
            <details class="more"><summary>Type the degrees</summary><div><div class="with-act"><input class="login-input" type="number" inputmode="decimal" min="0" max="360" step="0.01" aria-label="North in degrees" value="${degrees ?? ''}" data-degrees><button type="button" class="bldg-act" data-type>Use</button></div>${isSet ? '<button type="button" class="link" data-clear>Clear north and hide the photo</button>' : ''}</div></details>`;
    };
    const drawPanel = () => {
        const draft = on();
        const alone = graph && !(links.get(draft.code) ?? []).length;
        const at = `${codes.indexOf(draft.code) + 1} of ${codes.length}`;
        part('title').textContent = draft.name || 'No name';
        part('where').textContent = alone ? 'Too far from a walkway, so no arrows lead here' : named.length ? `Near ${photoPlaceName({ id: draft.code, coord: coordOf(draft) }, named)}, ${at}` : `Photo ${at}`;
        part('where').toggleAttribute('data-bad', Boolean(alone));
        const [name, shown] = [field('name'), field('shown')];
        if (name.value.trim() !== draft.name) name.value = draft.name; // a space that is being typed stays
        name.setAttribute('aria-invalid', String(!draft.name));
        part('name-wrong').hidden = Boolean(draft.name);
        field('floor').value = draft.floor;
        shown.checked = draft.is_visible;
        shown.disabled = draft.north_offset === null;
        part('shown-why').textContent = draft.north_offset === null ? 'Set north first.' : draft.is_visible ? 'People meet it on the campus map.' : 'Only you can see it.';
    };
    const drawSave = () => {
        const changed = changedCodes(state);
        const nameOf = (code) => escapeHtml(state.drafts.get(code).name || state.saved.get(code).name);
        saveBar.innerHTML = changed.length
            ? `<ul aria-label="Not saved yet">${changed.map((code) => `<li><button type="button" data-go="${code}">${nameOf(code)}</button><button type="button" data-undo="${code}" aria-label="Undo the changes of ${nameOf(code)}">${icon('M4 9h10.5a5.5 5.5 0 0 1 0 11H9M8 4 3.500 9 8 14')}</button></li>`).join('')}</ul>
                ${changed.length > 1 ? '<button type="button" class="btn btn-soft" data-undo-all>Undo all</button>' : ''}<button type="button" class="btn btn-primary" data-save-all ${saving ? 'disabled' : ''}>${saving ? 'Saving…' : saveWords(changed.length)}</button>`
            : '<p>Nothing to save.</p>';
    };
    const drawFloors = () => {
        const floors = floorsOf(state);
        const box = part('floors');
        box.hidden = !map || floors.length < 2;
        box.innerHTML = floors.map((each) => `<button type="button" data-to-floor="${each}" aria-pressed="${each === floor}">${ordinal(each)} floor</button>`).join('');
        if (map) note.textContent = floorWords([...state.drafts.values()], floor);
    };
    const draw = () => {
        drawDots();
        drawLook();
        drawOverlay();
        drawNorth();
        drawPanel();
        drawSave();
        drawFloors();
    };
    const apply = (next) => {
        state = next;
        draw();
    };

    // ---------- Opening a photo.
    const fly = (jump) => {
        const [center, zoom] = [coordOf(on()), Math.max(map.getZoom(), ZOOM)];
        map.easeTo({ center, zoom, pitch: 0, bearing: 0, duration: jump || calm.matches ? 0 : 600 });
    };
    const turned = () => {
        drawLook();
        drawOverlay();
    };
    let opening = 0;
    const showPhoto = async () => {
        const mine = ++opening;
        const { image } = on();
        const position = { yaw: yaw * RADIANS, pitch: -0.08 };
        failed.hidden = true;
        try {
            if (!viewer) {
                const [{ Viewer }] = await Promise.all([import('@photo-sphere-viewer/core'), import('@photo-sphere-viewer/core/index.css')]);
                if (mine !== opening) return;
                // The first photo is asked for with setPanorama too, so that it fails the same way.
                viewer = new Viewer({ container: part('viewer'), navbar: false, loadingTxt: 'Loading photo', defaultZoomLvl: 20, mousewheelCtrlKey: true });
                viewer.addEventListener('position-updated', ({ position: now }) => {
                    yaw = normalize(now.yaw / RADIANS);
                    turned();
                });
                viewer.addEventListener('zoom-updated', turned);
                viewer.addEventListener('size-updated', turned);
            }
            await viewer.setPanorama(image, { position, transition: false, showLoader: true });
            if (mine === opening) draw();
        } catch (error) {
            if (mine !== opening) return; // another photo was opened meanwhile
            console.error('The 360° photo could not be shown', error);
            failed.hidden = false;
        }
    };
    const open = (code, { jump = false } = {}) => {
        const was = on().north_offset;
        const facing = was === null ? null : viewBearing(was, yaw);
        state = select(state, code);
        aim = null;
        place = null;
        floor = on().floor;
        layers?.floor(floor);
        // It keeps looking the same way; the first time, along the walkway.
        const toward = (jump ? null : facing) ?? links.get(code)?.[0]?.bearing ?? 0;
        yaw = on().north_offset === null ? 0 : normalize(toward + on().north_offset);
        // A reload, and the way back, stay at this photo.
        history.replaceState(history.state, '', `?${new URLSearchParams({ photo: code })}`);
        back.href = `${listUrl}#photo-${code}`;
        draw();
        if (map) fly(jump);
        return showPhoto();
    };

    // ---------- The map: a press on a dot opens it; only the gold dot can be dragged.
    const dotAt = (point) => nearestDot([...state.drafts.values()].filter((draft) => draft.floor === floor).map((draft) => ({ code: draft.code, at: map.project(coordOf(draft)) })), point);
    const isGold = (point) => !aim && dotAt(point)?.code === state.selected;
    const wireMap = () => {
        let dragging = false;
        let dragged = 0;
        const take = (event) => {
            // The gold dot wins over a dot that lies under it.
            if (aim || on().floor !== floor || !nearestDot([{ at: map.project(coordOf(on())) }], event.point)) return;
            event.preventDefault(); // the map stays
            dragging = true;
        };
        const drag = ({ point, lngLat }) => {
            map.getCanvas().style.cursor = dragging ? 'grabbing' : aim === 'place' ? 'crosshair' : isGold(point) ? 'grab' : !aim && dotAt(point) ? 'pointer' : '';
            if (!dragging) return;
            dragged = Date.now();
            state = move(state, state.selected, { latitude: lngLat.lat, longitude: lngLat.lng });
            link();
            drawDots();
            drawLook();
            drawPanel();
        };
        const drop = () => {
            if (!dragging) return;
            dragging = false;
            draw();
        };
        for (const type of ['mousedown', 'touchstart']) map.on(type, take);
        for (const type of ['mousemove', 'touchmove']) map.on(type, drag);
        for (const type of ['mouseup', 'touchend', 'touchcancel']) window.addEventListener(type, drop);
        map.on('click', ({ point, lngLat }) => {
            if (Date.now() - dragged < AFTER_DRAG_MS) return;
            if (aim === 'place') {
                const to = [lngLat.lng, lngLat.lat];
                if (distanceBetween(coordOf(on()), to) < MIN_SPOT_METERS) return say('Too close', 'Press a place farther away, like a building or the gate.');
                place = to;
                return draw();
            }
            const found = aim ? null : dotAt(point);
            if (found && found.code !== state.selected) open(found.code);
        });
        map.on('zoom', drawLook);
        map.on('resize', () => fly(true)); // after the map's own, which shows the whole campus
    };
    const startMap = async () => {
        try {
            const { createCampusMap } = await import('./campus-map.js');
            const made = await createCampusMap(campus, root.dataset.mapUrl, { solid: true });
            made.map.setLayoutProperty('rooms', 'visibility', 'none');
            layers = addLayers(made.map);
            layers.floor(floor);
            map = made.map;
            wireMap();
            fly(true);
            draw();
        } catch (error) {
            console.error('Campus map failed to load', error);
            note.textContent = 'The map can’t load right now, so photos can’t be moved or turned to north. Reload the page to try again.';
            campus.closest('.bldg-campus').setAttribute('data-mapless', '');
        }
    };

    // ---------- Saving.
    const save = async () => {
        const [sent, changed] = [state, changedCodes(state)];
        const nameless = changed.find((code) => !state.drafts.get(code).name);
        if (nameless) {
            if (nameless !== state.selected) open(nameless);
            else if (aim) stop();
            return field('name').focus();
        }
        saving = true;
        wrong.hidden = true;
        drawSave();
        let refused = null;
        try {
            const response = await fetch(root.dataset.saveUrl, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': csrf() },
                body: JSON.stringify({ photos: payloadFor(state, changed) }),
            });
            if (response.ok) {
                state = markSaved(state, changed, sent);
                say(`${changed.length === 1 ? sent.drafts.get(changed[0]).name : `${changed.length} photos`} saved.`);
            } else if (response.status === 422) {
                refused = refusal(sent, changed, (await response.json()).errors);
            } else {
                refused = { text: response.status === 419 || response.status === 401 ? 'Nothing was saved: you were signed out. Sign in again in another tab, then reload this page.' : 'Nothing was saved: the server had a problem. Your changes are still here. Try again.' };
            }
        } catch {
            refused = { text: 'Nothing was saved: the server can’t be reached. Your changes are still here. Check the connection, then save again.' };
        }
        saving = false;
        draw();
        if (!refused) return north.closest('.spot').querySelector('[data-step="1"]').focus({ preventScroll: true });
        wrong.textContent = refused.text;
        wrong.hidden = false;
        if (refused.code && refused.code !== state.selected) open(refused.code);
        part('save-all')?.focus();
    };

    // A new shot of the open photo goes to the server at once. Changes that are not saved yet stay.
    const replace = async (input) => {
        const [file] = input.files;
        if (!file) return;
        const code = state.selected;
        const label = part('replace-label');
        const body = new FormData();
        body.append('photo', file);
        label.textContent = 'Replacing…';
        input.disabled = true;
        try {
            const response = await fetch(root.dataset.replaceUrl.replace('__CODE__', encodeURIComponent(code)), { method: 'POST', headers: { Accept: 'application/json', 'X-CSRF-TOKEN': csrf() }, body });
            const answer = await response.json().catch(() => null);
            if (response.ok) {
                state = setImage(state, code, answer.image);
                if (code === state.selected) showPhoto();
                say(answer.message);
            } else {
                say('The photo was not replaced', failureMessage(response.status, answer));
            }
        } catch {
            say('The photo was not replaced', 'The server can’t be reached. Check the connection and try again.');
        }
        label.textContent = 'Replace photo';
        input.disabled = false;
        input.value = '';
    };

    // ---------- The buttons.
    const setTo = (degrees) => {
        aim = null;
        place = null;
        apply(setNorth(state, state.selected, degrees));
        north.querySelector('[data-aim]').focus();
    };
    const stop = () => {
        aim = null;
        place = null;
        draw();
        north.querySelector('[data-aim]').focus();
    };
    const undo = (code) => {
        state = discard(state, code);
        wrong.hidden = true;
        link();
        floor = on().floor;
        layers?.floor(floor);
        draw();
        say(code ? 'Undone.' : 'All changes are undone.');
        (part('undo') ?? root.querySelector('[data-step="1"]')).focus({ preventScroll: true });
    };
    const presses = {
        step: (by) => open(codes[(codes.indexOf(state.selected) + Number(by) + codes.length) % codes.length]),
        go: open,
        undo,
        'undo-all': () => undo(null),
        'save-all': save,
        retry: showPhoto,
        'to-floor'(number) {
            floor = Number(number);
            layers.floor(floor);
            draw();
            part('floors').querySelector('[aria-pressed="true"]').focus();
        },
        aim(way) {
            if (floor !== on().floor) presses['to-floor'](on().floor);
            aim = way;
            place = null;
            trial = on().north_offset ?? guessNorth(yaw, nearestWalkBearing(graph, coordOf(on()), on().floor) ?? yaw);
            draw();
            north.querySelector(`[data-aim="${way}"]`).focus();
        },
        stop,
        turn(by) {
            if (!viewer) return;
            if (aim === 'walkways') {
                trial = normalize(trial + Number(by));
                return turned();
            }
            viewer.rotate({ yaw: (yaw + Number(by)) * RADIANS, pitch: viewer.getPosition().pitch });
        },
        set() {
            setTo(aim === 'place' ? northOffsetFrom(yaw, bearingBetween(coordOf(on()), place)) : trial);
            say('North is set.', 'Turn the photo to check it, then save.');
        },
        type() {
            const typed = part('degrees');
            if (typed.value === '' || !typed.checkValidity()) return typed.reportValidity();
            setTo(typed.value);
        },
        clear: () => setTo(''),
    };
    root.addEventListener('click', ({ target }) => {
        const button = target.closest('button');
        for (const [name, press] of Object.entries(presses)) {
            const value = button?.getAttribute(`data-${name}`);
            if (value !== null && value !== undefined) return press(value);
        }
    });
    root.addEventListener('keydown', ({ key, target }) => {
        if (key === 'Escape' && aim) stop();
        if (key === 'Enter' && target.matches('[data-degrees]')) presses.type();
    });
    field('name').addEventListener('input', ({ target }) => {
        state = setName(state, state.selected, target.value);
        drawDots();
        drawPanel();
        drawSave();
    });
    field('floor').addEventListener('change', ({ target }) => {
        state = setFloor(state, state.selected, target.value);
        floor = on().floor;
        link();
        layers?.floor(floor);
        draw();
    });
    field('shown').addEventListener('change', ({ target }) => apply(setVisible(state, state.selected, target.checked)));
    part('replace').addEventListener('change', ({ target }) => replace(target));
    window.addEventListener('beforeunload', (event) => {
        if (hasUnsaved(state)) event.preventDefault();
    });

    draw();
    // First the walkways: they say which way the first photo looks. The photo does not wait for the map to be drawn.
    const data = await loadMapData(root.dataset.mapUrl).catch(() => null);
    if (data) {
        graph = buildGraph(data);
        landmarks = data.landmarks;
        named = namedBuildings(data.buildings, landmarks);
        link();
    }
    open(state.selected, { jump: true });
    startMap();
}

/** Only on a big screen: on a small one the page says so, and nothing is loaded for it. */
export function initPanoramaMapEditor(root) {
    if (big.matches) start(root);
    else big.addEventListener('change', () => start(root), { once: true });
}
