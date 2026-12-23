// The campus drawn in an <svg>, seen from the gates and from above (colours: .walk-* in campus-walk.css). Shared by the moving
// background of sign in (index.js) and the maps of Saved places (places-map.js) and the active alert (alert-map.js).
const ROTATION = (130 * Math.PI) / 180; // the campus lies wide, with the gates in front
export const TILT = 0.72;

const SVG = 'http://www.w3.org/2000/svg';
/** One element of the drawing. */
export const shape = (tag, attributes, text = '') => {
    const el = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    el.textContent = text;
    return el;
};

const [cos, sin] = [Math.cos(ROTATION), Math.sin(ROTATION)];
/** Meters on campus to a point of the drawing. */
export const lay = ([x, y]) => [x * cos - y * sin, -(x * sin + y * cos) * TILT];
/** Points of the drawing as the `d` of a <path>. */
export const path = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');

/** Draws the campus (campusFrom) and gives the drawing's box and two empty paths for a route: all of it, and the part walked. */
export function drawMap(svg, campus) {
    const ground = campus.ground.map(lay);
    const [xs, ys] = [0, 1].map((axis) => ground.map((p) => p[axis]));
    const box = { x: Math.min(...xs) - 4, y: Math.min(...ys) - 4 };
    Object.assign(box, { w: Math.max(...xs) + 4 - box.x, h: Math.max(...ys) + 6 - box.y });
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);

    const area = (kind, ring, more = {}) => shape('path', { class: `walk-${kind}`, d: `${path(ring)}Z`, ...more });
    const layers = [
        area('ground', ground),
        ...campus.areas.map((a) => area(a.type === 'evacuation' ? 'lawn' : 'court', a.ring.map(lay))),
        ...campus.walkways.map((w) => shape('path', { class: 'walk-way', d: path(w.line.map(lay)) })),
        ...campus.blocks.flatMap((b) => {
            const ring = b.ring.map(lay);
            const up = 1.2 + b.floors * 0.9;
            return [area('wall', ring), area('roof', ring.map(([x, y]) => [x, y - up]), { 'data-building': b.id })];
        }),
    ];
    const route = ['walk-route-done', 'walk-route'].map((name) => shape('path', { class: name, pathLength: 1 }));
    svg.replaceChildren(...layers, ...route);
    return { box, route };
}
