// Emergency alerts in the portal (portal/alerts-page): where the active alert is on a small map of the campus, and how long
// ago it was sent. The page says both in words too.
import { TILT, drawMap, lay, shape } from './campus-walk/draw.js';
import { campusFrom } from './landing/campus-data.js';
import { loadMapData } from './map-data.js';

/** "just now", "4 minutes ago", "2 hours ago". */
export function agoText(seconds) {
    const minutes = Math.floor(seconds / 60);
    if (minutes < 1) return 'just now';
    const [count, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 24 * 60 ? [Math.floor(minutes / 60), 'hour'] : [Math.floor(minutes / 1440), 'day'];
    return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

export function initSentTime(time) {
    const sent = Date.parse(time.dateTime);
    setInterval(() => { time.textContent = agoText((Date.now() - sent) / 1000); }, 30_000);
}

export function initAlertMap(root) {
    const { mapUrl, buildings, lng, lat, radius } = root.dataset;
    loadMapData(mapUrl)
        .then((data) => {
            const campus = campusFrom(data);
            const svg = root.querySelector('svg');
            const { box } = drawMap(svg, campus);
            root.style.setProperty('--ratio', box.w / box.h);
            const hit = JSON.parse(buildings);
            for (const roof of svg.querySelectorAll('.walk-roof')) roof.toggleAttribute('data-hit', hit.includes(roof.dataset.building));
            if (lng) {
                const [cx, cy] = lay(campus.toMeters([Number(lng), Number(lat)]));
                // A circle on the ground, seen from the drawing's angle.
                const zone = { cx, cy, rx: Number(radius), ry: Number(radius) * TILT };
                svg.append(shape('ellipse', { class: 'alert-zone', ...zone }), shape('ellipse', { class: 'alert-ring', ...zone }), shape('circle', { class: 'alert-spot', cx, cy, r: 3 }));
            }
            root.classList.add('on');
        })
        .catch((error) => {
            console.error('Campus map failed to load', error);
            root.hidden = true;
        });
}
