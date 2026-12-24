// Emergency alerts (portal/alerts-page, admin/alerts-page) and an alert's report: where the alert is on the campus map, and
// how long ago it was sent. The page says both in words too.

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

export async function initAlertMap(root) {
    const { mapUrl, buildings, lng, lat, radius } = root.dataset;
    try {
        // Loaded only when there is a place to show: an alert for the whole campus has no map.
        const { addAlertLayers, alertPin, createCampusMap } = await import('./campus-map.js');
        const { map } = await createCampusMap(root, mapUrl);
        const pin = lng ? [Number(lng), Number(lat)] : null;
        addAlertLayers(map)({ affected: JSON.parse(buildings), pin, radius: Number(radius) });
        if (pin) alertPin().setLngLat(pin).addTo(map);
    } catch (error) {
        console.error('Campus map failed to load', error);
        root.hidden = true;
    }
}
