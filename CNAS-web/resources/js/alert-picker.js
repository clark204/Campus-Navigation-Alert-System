// "Send emergency alert" (partials/alert-send-form): tap the campus map to put the pin where it is happening. The building under
// the pin is ticked by itself (more can be ticked in the list), the danger zone is drawn around it, and choosing a kind
// brings its wording, unless the sender has changed it, and its level.
import { addAlertLayers, alertPin, createCampusMap } from './campus-map.js';
import { buildingAt, locationLabel } from './navigation/incident.js';

const WORDING_FIELDS = ['title', 'message', 'what_to_do', 'instructions'];
// A finger that lands this close to a building (px) means the building.
const FINGER = 9;

export async function initAlertPicker(form) {
    const $ = (selector) => form.querySelector(selector);
    const templates = JSON.parse(form.dataset.templates);
    const campusWide = new Set(JSON.parse(form.dataset.campusWide));
    const [latitude, longitude, radiusField, hint, clearButton] = ['latitude', 'longitude', 'radius', 'hint', 'clear'].map((name) => $(`[data-picker-${name}]`));
    const boxes = [...form.querySelectorAll('input[name="building_codes[]"]')];
    const wording = Object.fromEntries(WORDING_FIELDS.map((name) => [name, form.elements.namedItem(name)]));
    const chosenType = () => $('input[name="type"]:checked');
    const radius = () => Number($('input[name="danger_radius_m"]:checked')?.value ?? 50);
    const pin = () => (latitude.value && longitude.value ? [Number(longitude.value), Number(latitude.value)] : null);
    let draw = () => {}; // set once the map is there

    // ---------- The wording follows the kind until the sender changes it
    let wordingType = chosenType()?.value;
    const untouched = () => WORDING_FIELDS.every((name) => wording[name].value.trim() === (templates[wordingType]?.[name] ?? '').trim());
    form.addEventListener('change', (event) => {
        if (event.target.name !== 'type') return;
        const type = event.target.value;
        if (untouched()) WORDING_FIELDS.forEach((name) => (wording[name].value = templates[type]?.[name] ?? ''));
        wordingType = type;
        // "Other" has no text of its own, and what is happening is required: show the empty field.
        if (!wording.message.value) $('[data-wording-more]').open = true;
        const level = $(`input[name="severity"][value="${event.target.dataset.defaultSeverity}"]`);
        if (level) {
            level.checked = true;
            // A change made by a script says nothing by itself; the line under the levels and the phone need it.
            level.dispatchEvent(new Event('change', { bubbles: true }));
        }
        refresh();
    });
    $('[data-picker-drill]').addEventListener('change', () => refresh());

    // ---------- Where it is, in words
    let autoBuilding = null; // ticked because the pin is on it: unticked again when the pin leaves it

    function refresh() {
        const checked = boxes.filter((box) => box.checked);
        const label = locationLabel(checked.map((box) => box.dataset.buildingName), pin() !== null);
        $('[data-picker-location]').textContent = label;
        form.dispatchEvent(new Event('alert-location-change')); // the phone says it too (alert-wording.js)
        $('[data-picker-building-count]').textContent = checked.length ? `(${checked.length})` : '';
        radiusField.disabled = clearButton.hidden = pin() === null;
        hint.textContent = pin()
            ? 'Drag the pin to move it.'
            : campusWide.has(chosenType()?.value)
              ? 'It goes to the whole campus. Tap the map only if one area is hit.'
              : 'Tap the map where it is happening, or leave it for the whole campus.';

        const drill = $('[data-picker-drill]').checked ? 'DRILL ' : '';
        form.dataset.confirm = `Send this ${drill}${chosenType()?.dataset.typeLabel.toLowerCase()} alert (${label}) to everyone now?`;
        draw(checked.map((box) => box.value));
    }
    for (const box of boxes) {
        box.addEventListener('change', () => {
            if (box.value === autoBuilding) autoBuilding = null; // the sender decided about it
            refresh();
        });
    }
    radiusField.addEventListener('change', refresh);

    function setPin(point, building = null) {
        [longitude.value, latitude.value] = point ? point.map((degrees) => degrees.toFixed(7)) : ['', ''];
        if (autoBuilding && autoBuilding !== building) {
            boxes.find((box) => box.value === autoBuilding).checked = false;
            autoBuilding = null;
        }
        const box = boxes.find((option) => option.value === building);
        if (box && !box.checked) {
            box.checked = true;
            autoBuilding = building;
        }
        refresh();
    }
    clearButton.addEventListener('click', () => setPin(null));
    refresh();

    // ---------- The map
    const container = $('[data-picker-map]');
    let map, show, buildings;
    try {
        // With a mouse the wheel zooms at once; on a phone one finger still scrolls the form.
        const campus = await createCampusMap(container, form.dataset.mapUrl, { scrollPage: matchMedia('(pointer: coarse)').matches });
        map = campus.map;
        show = addAlertLayers(map);
        buildings = campus.data.buildings.features.map(({ properties, geometry }) => ({ ...properties, ring: geometry.coordinates[0] }));
    } catch (error) {
        console.error('Campus map failed to load', error);
        container.parentElement.setAttribute('data-failed', '');
        return;
    }
    const marker = alertPin({ draggable: true });
    draw = (affected) => {
        if (pin()) marker.setLngLat(pin()).addTo(map);
        else marker.remove();
        show({ affected, pin: pin(), radius: radius() });
    };
    const drop = (point) => setPin(point, buildingAt(point, buildings));

    map.on('click', ({ point, originalEvent }) => {
        if (originalEvent.target.closest('.alert-pin')) return;
        const reach = originalEvent.pointerType === 'touch' ? [0, FINGER, -FINGER] : [0];
        const near = reach.flatMap((dy) => reach.map((dx) => map.unproject([point.x + dx, point.y + dy]).toArray()));
        drop(near.find((spot) => buildingAt(spot, buildings)) ?? near[0]);
    });
    marker.on('dragend', () => drop(marker.getLngLat().toArray()));
    refresh(); // also the pin of a form that came back with an error
}
