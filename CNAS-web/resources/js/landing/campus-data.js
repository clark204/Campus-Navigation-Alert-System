// The landing page's campus: GET /api/map turned into meters for the drawing (campus-model.js), the rooms to search,
// and the walking route to each one, worked out by the same modules as /navigate so both give the same directions.
import { addEvacuationTargets } from '../navigation/evacuation.js';
import { buildGraph, listPlaces } from '../navigation/graph.js';
import { buildManeuvers } from '../navigation/instructions.js';
import { findRoute } from '../navigation/router.js';

const METERS_PER_DEGREE = 111320;
const WALKING_SPEED = 1.2; // m/s, as on /navigate
// A facility this big is open ground, like the court, and is drawn flat; a smaller one (the guard post) is a hut.
const OPEN_GROUND_M2 = 100;

const ORDINALS = { 2: '2nd', 3: '3rd' };

// Rounded like formatDistance on /navigate, so both pages give the same number.
export const distanceText = (meters) => `${meters < 10 ? Math.round(meters) : Math.round(meters / 5) * 5} m`;

export const walkTime = (meters) => `about ${Math.max(1, Math.round(meters / WALKING_SPEED / 60))} min walk`;

export const placeDetail = ({ building, floor }) => (floor > 1 ? `${building}, ${ORDINALS[floor] ?? `${floor}th`} floor` : building);

export function ringArea(ring) {
    return Math.abs(ring.reduce((sum, [x, y], i) => {
        const [nextX, nextY] = ring[(i + 1) % ring.length];
        return sum + x * nextY - nextX * y;
    }, 0)) / 2;
}

const centerOf = (ring) => ring.reduce(([x, y], p) => [x + p[0] / ring.length, y + p[1] / ring.length], [0, 0]);

// Rooms matching what was typed (name or building), the ones whose name starts with it first.
export function searchPlaces(places, query) {
    const typed = query.trim().toLowerCase();
    const words = typed.split(/\s+/).filter(Boolean);
    const starts = (place) => Number(place.name.toLowerCase().startsWith(typed));
    return places
        .filter((place) => words.every((word) => `${place.name} ${place.building}`.toLowerCase().includes(word)))
        .sort((a, b) => starts(b) - starts(a));
}

// `data` is what loadMapData gives. Throws when the map has no campus outline or no Entrance Gate.
export function campusFrom(data) {
    const features = data.buildings.features;
    const outline = features.find((f) => f.properties.type === 'campus').geometry.coordinates[0];
    const middle = (axis) => (Math.min(...outline.map((c) => c[axis])) + Math.max(...outline.map((c) => c[axis]))) / 2;
    const [lng0, lat0] = [middle(0), middle(1)];
    const metersPerLng = METERS_PER_DEGREE * Math.cos((lat0 * Math.PI) / 180);
    const toMeters = ([lng, lat]) => [(lng - lng0) * metersPerLng, (lat - lat0) * METERS_PER_DEGREE];
    const toLngLat = ([x, y]) => [lng0 + x / metersPerLng, lat0 + y / METERS_PER_DEGREE];

    const shapes = features.map((f) => {
        const ring = f.geometry.coordinates[0].slice(0, -1).map(toMeters);
        const { id, name, type, floors = 1 } = f.properties;
        return { id, name, type, floors, ring, stands: type === 'building' || (type === 'facility' && ringArea(ring) < OPEN_GROUND_M2) };
    });
    const buildingNames = new Map(shapes.map((shape) => [shape.id, shape.name]));

    const graph = buildGraph(data, { warn: () => {} });
    const all = listPlaces(graph, data.paths);
    const gate = all.find((place) => place.id === 'p1') ?? all.find((place) => place.kind === 'gate');
    const places = all
        .filter((place) => place.kind === 'room')
        .map((place) => ({ ...place, building: buildingNames.get(place.buildingId) ?? '' }));

    const pointsOf = (route) => route.nodes.map((node) => [...toMeters(node.coord), node.floor ?? 1]);
    const routes = new Map();
    // The walk from the Entrance Gate: { points: [x, y, floor][], meters, steps: { text, at }[] }, or null without one.
    const routeTo = (place) => {
        if (!routes.has(place.id)) {
            const route = findRoute(graph, gate.nodeId, place.nodeId);
            routes.set(place.id, route && {
                points: pointsOf(route),
                meters: route.length,
                steps: buildManeuvers(route, graph, {
                    landmarks: data.landmarks,
                    buildings: data.buildings,
                    originName: gate.name,
                    destinationName: place.name,
                }).map(({ text, along }) => ({ text, at: along })),
            });
        }
        return routes.get(place.id);
    };

    // The walk from a room or the gate to a room, as points; null without one.
    const walkBetween = (from, to) => {
        const route = findRoute(graph, from.nodeId, to.nodeId);
        return route && pointsOf(route);
    };

    // An example way out, from a room to the evacuation area; null without an area or a way there.
    const wayOutFrom = (place) => {
        const area = features.find((f) => f.properties.type === 'evacuation');
        if (!area) return null;
        const route = findRoute(graph, place.nodeId, addEvacuationTargets(graph, area.geometry.coordinates[0]));
        return route && [...pointsOf(route), [...centerOf(shapes.find((shape) => shape.id === area.properties.id).ring), 1]];
    };

    return {
        toMeters,
        toLngLat,
        ground: shapes.find((shape) => shape.type === 'campus').ring,
        areas: shapes.filter((shape) => shape.type === 'evacuation' || (shape.type === 'facility' && !shape.stands)),
        blocks: shapes.filter((shape) => shape.stands),
        walkways: data.paths.features
            .filter((f) => (f.properties.floor ?? 1) === 1)
            .map((f) => ({ type: f.properties.type, line: f.geometry.coordinates.map(toMeters) })),
        gate: { name: gate.name, nodeId: gate.nodeId, at: toMeters(graph.nodes.get(gate.nodeId).coord) },
        places,
        routeTo,
        walkBetween,
        wayOutFrom,
    };
}
