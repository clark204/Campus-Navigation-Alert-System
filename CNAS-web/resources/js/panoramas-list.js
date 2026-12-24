// Admin > 360° photos (admin/panoramas-page): every photo as a tile under the place it is near, and as a dot on the campus. A
// press on either opens the photo over the map, to look around and walk on from there, hidden photos too; the gold part on
// the map shows which way it looks. Under the photo is what can be done with it. The list, the search and the photos work
// without the map. css/panoramas.css.
import { initSearch } from './buildings-page.js';
import { loadMapData } from './map-data.js';
import { buildGraph } from './navigation/graph.js';
import { createViewerSession, offset, viewCone } from './panoramas.js';
import { walkLinks } from './photo-links.js';

const EQUATOR = 40075016; // meters
const [GOLD, MAROON] = ['#F0B429', '#581825'];
const PRESS_PX = 18; // a dot is small: a press this near counts
const PEEK = { width: 176, height: 132 }; // css/panoramas.css .pano-peek
const LOOK_PX = 64;
const scrolling = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** The photos of the page (PanoramaController::listed) in the shape the viewer uses. */
export const photosOf = (list) =>
    list.map((photo) => ({
        id: photo.code,
        name: photo.name,
        where: photo.where,
        shown: photo.is_visible,
        floor: photo.floor ?? 1,
        northOffset: photo.north_offset ?? null,
        image: photo.image,
        thumb: photo.thumb,
        coord: [Number(photo.longitude), Number(photo.latitude)],
    }));

/** The words under the open photo. Without north it can't be shown to users, so that comes first. */
export const wordsFor = ({ northOffset }) =>
    northOffset === null
        ? { locked: true, toggle: 'Set north to show it', edit: 'Set north' }
        : { locked: false, toggle: 'Shown to users', edit: 'Edit' };

/** The dot nearest to a point on the screen, or null when none is near enough. `dots`: [{ at: { x, y }, … }]. */
export function nearestDot(dots, { x, y }, within = PRESS_PX) {
    let nearest = null;
    for (const dot of dots) {
        const off = Math.hypot(dot.at.x - x, dot.at.y - y);
        if (off < (nearest?.off ?? within)) nearest = { ...dot, off };
    }
    return nearest;
}

/** Where the small picture of a dot goes: above it, or under it near the top, and never past the sides. */
export const peekAt = ({ x, y }, frameWidth) => ({
    x: Math.max(8, Math.min(x - PEEK.width / 2, frameWidth - PEEK.width - 8)),
    y: y < PEEK.height ? y + 16 : y - PEEK.height,
});

/** The campus; without it a line says so, and the photos take its place. */
async function startMap(root) {
    const container = root.querySelector('[data-campus]');
    const note = root.querySelector('[data-map-note]');
    try {
        const { createCampusMap } = await import('./campus-map.js');
        const campus = await createCampusMap(container, root.dataset.mapUrl, { solid: true, margin: container.clientWidth < 480 ? 10 : 20 });
        campus.map.setLayoutProperty('rooms', 'visibility', 'none');
        note.hidden = true;
        return campus;
    } catch (error) {
        console.error('Campus map failed to load', error);
        note.textContent = root.dataset.photos ? 'The map can’t load right now. You can still open the photos from the list.' : 'The map can’t load right now.';
        container.closest('.bldg-campus').setAttribute('data-mapless', '');
        return null;
    }
}

/**
 * The dots, full when people see the photo and a ring when they don't, and the open photo: draw(photos), stand(photo or
 * null), look({ yaw, fov }), over(id).
 */
function createDots({ map, showCampus }, { onOver, onPress }) {
    const container = map.getContainer();
    const collection = (features) => ({ type: 'FeatureCollection', features });
    const fill = (id) => ['case', ['==', ['get', 'id'], id ?? ''], GOLD, ['get', 'shown'], MAROON, '#fff'];
    const isOpen = (photo) => ['==', ['get', 'id'], photo?.id ?? ''];
    map.addSource('look', { type: 'geojson', data: collection([]) });
    map.addSource('photos', { type: 'geojson', data: collection([]) });
    map.addLayer({ id: 'look', type: 'fill', source: 'look', paint: { 'fill-color': GOLD, 'fill-opacity': 0.7, 'fill-outline-color': MAROON } });
    map.addLayer({
        id: 'photos', type: 'circle', source: 'photos',
        paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 16.5, 3, 18, 5, 20, 8],
            'circle-color': fill(null),
            'circle-stroke-color': ['case', ['get', 'shown'], '#fff', MAROON],
            'circle-stroke-width': 1.5,
        },
    });
    map.addLayer({ id: 'open-photo', type: 'circle', source: 'photos', filter: isOpen(null), paint: { 'circle-radius': 9, 'circle-color': GOLD, 'circle-stroke-color': MAROON, 'circle-stroke-width': 3 } });

    let photos = [];
    let open = null;
    let looking = { yaw: 0, fov: 90 };
    const drawLook = () => {
        if (!open) return map.getSource('look').setData(collection([]));
        const { bearing, width } = viewCone(looking.yaw, looking.fov);
        const meters = (LOOK_PX * EQUATOR * Math.cos((open.coord[1] * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
        const edge = Array.from({ length: 13 }, (_, i) => offset(open.coord, bearing + width * (i / 12 - 0.5), meters));
        map.getSource('look').setData({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[open.coord, ...edge, open.coord]] } });
    };
    // Seen from above, so that no building stands in front of the walkway. MapLibre itself leaves the motion out with
    // reduced motion.
    const goTo = ({ coord }, jump) => map.easeTo({ center: coord, zoom: Math.max(map.getZoom(), 19), pitch: 0, duration: jump ? 0 : 600 });

    const peek = Object.assign(document.createElement('div'), { className: 'pano-peek', hidden: true });
    peek.setAttribute('aria-hidden', 'true'); // the list has the same photos
    const [picture, name] = [document.createElement('img'), document.createElement('b')];
    peek.append(picture, name);
    container.after(peek);
    const under = (point) => nearestDot(photos.map((photo) => ({ photo, at: map.project(photo.coord) })), point);
    const pointAt = (found) => {
        map.getCanvas().style.cursor = found ? 'pointer' : '';
        onOver(found?.photo.id ?? null);
        peek.hidden = !found || found.photo.id === open?.id;
        if (peek.hidden) return;
        picture.src = found.photo.thumb;
        name.textContent = found.photo.name;
        const { x, y } = peekAt(found.at, container.clientWidth);
        peek.style.translate = `${x}px ${y}px`;
    };
    map.on('mousemove', ({ point }) => pointAt(under(point)));
    map.on('mouseout', () => pointAt(null));
    map.on('click', ({ point }) => {
        const found = under(point);
        pointAt(null);
        if (found) onPress(found.photo.id);
    });
    map.on('zoom', drawLook);
    map.on('resize', () => open && goTo(open, true)); // after the map's own, which shows the whole campus

    return {
        draw(next) {
            photos = next;
            map.getSource('photos').setData(collection(photos.map(({ id, shown, coord }) => ({ type: 'Feature', properties: { id, shown }, geometry: { type: 'Point', coordinates: coord } }))));
        },
        stand(photo) {
            const was = open;
            open = photo;
            map.setFilter('open-photo', isOpen(open));
            drawLook();
            // The photo opens in the room of the map, and gives it back.
            if (!was !== !open) map.resize();
            if (open) goTo(open, !was);
            else if (was) showCampus();
        },
        look(view) {
            looking = view;
            drawLook();
        },
        over: (id) => map.setPaintProperty('photos', 'circle-color', fill(id)),
    };
}

export async function initPanoramasList(root) {
    if (!root.dataset.photos) {
        startMap(root); // no photos yet: only the campus they will stand on
        return;
    }

    const part = (name) => root.querySelector(`[data-${name}]`);
    const [box, bar, failed, list, unsaved] = ['photo', 'bar', 'photo-failed', 'list', 'unsaved'].map(part);
    const [showing, replacing, deleting] = ['visibility', 'replace-one', 'delete'].map((name) => bar.querySelector(`[data-${name}]`));
    const toggle = part('shown');
    const campus = root.querySelector('.bldg-campus');
    const search = initSearch(root);
    const rowOf = (id) => root.querySelector(`[data-place="${id}"]`);
    const rows = () => root.querySelectorAll('[data-place]');
    let photos = photosOf(JSON.parse(root.dataset.photos));
    const find = (id) => photos.find((photo) => photo.id === id) ?? null;
    let on = null;
    let dots = null; // once the map is there
    let saving = false;
    let looking = { yaw: 0, fov: 90 }; // kept here too: the photo can be there before the map
    const look = (view) => {
        looking = view;
        dots?.look(view);
    };

    const drawDots = () => dots?.draw(photos.filter(({ id }) => search.codes.includes(id)));
    const drawBar = () => {
        const { locked, toggle: says, edit } = wordsFor(on);
        part('name').textContent = on.name;
        part('where').textContent = on.where;
        for (const each of bar.querySelectorAll('[data-url]')) each[each.matches('a') ? 'href' : 'action'] = each.dataset.url.replace('__CODE__', on.id);
        showing.elements.is_visible.value = on.shown ? 0 : 1;
        toggle.setAttribute('aria-checked', String(on.shown));
        toggle.disabled = locked;
        part('shown-label').textContent = says;
        part('edit').textContent = edit;
        part('edit').toggleAttribute('data-first', locked);
        deleting.dataset.confirm = `Delete ${on.name}? Its photo is removed from the site.`;
    };
    const mark = () => {
        for (const row of rows()) row.querySelector('[data-press]').setAttribute('aria-pressed', String(row.dataset.place === on?.id));
    };
    const enable = () => {
        for (const row of rows()) row.querySelector('[data-press]').disabled = false;
    };

    /** The tile of the open photo comes into view: in the list beside the photo, or on the page under it. */
    const reveal = () => {
        const row = rowOf(on.id);
        if (!row || row.hidden) return;
        const { top, bottom } = row.getBoundingClientRect();
        const heading = 48;
        if (getComputedStyle(list).overflowY === 'auto') {
            const frame = list.getBoundingClientRect();
            if (top < frame.top || bottom > frame.bottom) list.scrollBy({ top: top - frame.top - heading, behavior: scrolling() });
            return;
        }
        const { position, top: stuckAt } = getComputedStyle(campus);
        // On a phone on its side nothing stays on the screen: there the photo itself comes first.
        if (position !== 'sticky') return campus.scrollIntoView({ block: 'start', behavior: scrolling() });
        const under = parseFloat(stuckAt) + campus.offsetHeight; // once the photo has reached the top bar
        if (top < campus.getBoundingClientRect().bottom || bottom > innerHeight) window.scrollBy({ top: top - under - heading, behavior: scrolling() });
    };

    const show = (photo) => {
        on = photo;
        failed.hidden = true;
        unsaved.textContent = '';
        box.style.backgroundImage = `url("${photo.thumb}")`;
        for (const each of [box, bar]) each.hidden = false;
        root.setAttribute('data-open', '');
        // The page opens at this photo again after Edit, Replace photo or a reload.
        history.replaceState(history.state, '', `#photo-${photo.id}`);
        part('pressed').textContent = `${photo.name}. ${photo.where}`;
        drawBar();
        mark();
        dots?.stand(photo);
        reveal();
    };

    // The viewer starts with the first photo that is opened. The arrows between the photos follow the walkways, so without
    // the map data there are none.
    let links = new Map();
    let session = null;
    let starting = null;
    let loading = null;
    const start = () => (starting ??= loadMapData(root.dataset.mapUrl)
        .catch(() => null)
        .then((data) => {
            if (data) links = walkLinks(buildGraph(data), photos, { landmarks: data.landmarks });
            session = createViewerSession({
                points: photos,
                links,
                load: async (container, options) => (await import('./panorama-viewer.js')).loadViewer(container, { ...options, navbar: false }),
                ui: {
                    container: part('viewer'),
                    show: ({ id }) => id !== on?.id && show(find(id)), // walked on along an arrow
                    view: look,
                    hide: () => {},
                    fail: () => (failed.hidden = false),
                },
            });
        }));
    const open = async (id) => {
        show(find(id));
        await start();
        if (on?.id !== id) return; // closed or another one pressed in the meantime
        if (loading) session.close(); // the first photo is still on its way
        const mine = (loading = {});
        const yaw = links.get(id)?.[0]?.bearing ?? 0; // along the walkway, to the next photo
        look({ yaw, fov: 90 });
        await session.open(id, { yaw });
        if (loading === mine) loading = null;
    };
    const close = () => {
        if (!on) return;
        if (campus.contains(document.activeElement)) rowOf(on.id)?.querySelector('[data-press]').focus({ preventScroll: true });
        on = null;
        loading = null;
        session?.close();
        for (const each of [box, bar]) each.hidden = true;
        root.removeAttribute('data-open');
        history.replaceState(history.state, '', location.pathname + location.search);
        part('pressed').textContent = '';
        mark();
        dots?.stand(null);
    };

    // "Shown to users" is saved in place: the server answers with this page, and the photo may stand in another group there.
    showing.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (saving) return;
        saving = true;
        unsaved.textContent = '';
        toggle.setAttribute('aria-checked', String(!on.shown));
        try {
            const response = await fetch(showing.action, { method: 'POST', body: new FormData(showing) });
            const page = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('[data-panoramas-list]');
            if (!response.ok || !page) throw new Error(`HTTP ${response.status}`);
            photos = photosOf(JSON.parse(page.dataset.photos));
            for (const name of ['groups', 'legend']) part(name).replaceChildren(...page.querySelector(`[data-${name}]`).childNodes);
            enable();
            on = on && find(on.id);
            search.filter();
            mark();
            if (on) reveal();
        } catch (error) {
            console.error('Showing or hiding a photo failed', error);
            unsaved.textContent = 'That was not saved. Reload the page and try again.';
        }
        saving = false;
        if (on) drawBar();
    });

    search.changed = drawDots;
    enable();
    list.addEventListener('click', ({ target }) => {
        const id = target.closest('[data-press]')?.closest('[data-place]').dataset.place;
        if (id) id === on?.id ? close() : open(id);
    });
    list.addEventListener('mouseover', ({ target }) => dots?.over(target.closest('[data-place]')?.dataset.place ?? null));
    list.addEventListener('mouseleave', () => dots?.over(null));
    part('close').addEventListener('click', close);
    part('retry').addEventListener('click', () => open(on.id));
    // The dialogs of this page close on Escape too, and then the photo stays.
    window.addEventListener('keydown', (event) => event.key === 'Escape' && !event.defaultPrevented && close());

    const first = location.hash.replace('#photo-', '');
    if (find(first)) open(first);

    const map = await startMap(root);
    if (!map) return;
    dots = createDots(map, {
        onOver: (id) => {
            for (const row of rows()) row.toggleAttribute('data-over', row.dataset.place === id);
        },
        onPress: (id) => id !== on?.id && open(id),
    });
    drawDots();
    part('legend').hidden = false;
    dots.look(looking);
    if (on) dots.stand(on);
}
