// The dark edge around each roof on a map with standing buildings (campus-map.js). Without it, buildings that touch look
// like one block.
const METERS_PER_DEGREE = 111320;

/** A strip along the inside of every side of each building, `width` meters wide, with the building's id and floors. */
export function roofEdges({ features }, width = 0.6) {
    const buildings = features.filter(({ properties }) => properties.type === 'building');
    return {
        type: 'FeatureCollection',
        features: buildings.map(({ properties: { id, floors }, geometry }) => {
            const ring = geometry.coordinates[0];
            const [lng0, lat0] = ring[0];
            const perLng = METERS_PER_DEGREE * Math.cos((lat0 * Math.PI) / 180);
            const points = ring.map(([lng, lat]) => [(lng - lng0) * perLng, (lat - lat0) * METERS_PER_DEGREE]);
            const sides = points.slice(1).map((end, i) => [points[i], end]);
            const turn = Math.sign(sides.reduce((area, [[x, y], [x2, y2]]) => area + x * y2 - x2 * y, 0));
            const strips = sides.flatMap(([[x, y], [x2, y2]]) => {
                const length = Math.hypot(x2 - x, y2 - y);
                if (!length) return [];
                const [inX, inY] = [((y - y2) / length) * width * turn, ((x2 - x) / length) * width * turn];
                const strip = [[x, y], [x2, y2], [x2 + inX, y2 + inY], [x + inX, y + inY], [x, y]];
                return [[strip.map(([east, north]) => [lng0 + east / perLng, lat0 + north / METERS_PER_DEGREE])]];
            });
            return { type: 'Feature', properties: { id, floors }, geometry: { type: 'MultiPolygon', coordinates: strips } };
        }),
    };
}
