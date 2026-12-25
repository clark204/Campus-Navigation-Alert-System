import { projectionFor, type CampusMap } from './campus-map';

// The campus as a picture: seen from the side, with walls, roofs, windows and trees. Only on Welcome ("scene") and at
// the top of Sign in ("night"); every map people use is flat (campus-svg.tsx). Worked out from the real map, in meters.

type Point = [number, number];

/** Meters a floor adds on the picture. */
const FLOOR = 3.4;

const LOOKS = {
  scene: { ground: '#A9D18E', evacuation: '#5FAE5C', court: '#E0D0B8', way: '#FFFDF6', gate: '#F0B429', roof: '#A9382E', edge: '#8D2C23', light: '#F7E1A4', dark: '#DDBF70', window: '#7A5629' },
  night: { ground: '#7F3243', evacuation: '#8C4A4E', court: '#96505B', way: '#DDBFAE', gate: '#F0B429', roof: '#A6505F', edge: '#BC6A76', light: '#4A131F', dark: '#3D0F18', window: null },
} as const;
const LIT = { roof: '#F0B429', edge: '#B98512', light: '#C48E1B', dark: '#A8770F' };

export type PictureLook = keyof typeof LOOKS;
export type PictureShape = { key: string; d: string; fill?: string; stroke?: string; width?: number };

const path = (points: Point[], close = true) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('') + (close ? 'Z' : '');
const sides = (ring: Point[]) => ring.map((p, i): [Point, Point] => [p, ring[(i + 1) % ring.length]]);
const signedArea = (ring: Point[]) => sides(ring).reduce((sum, [a, b]) => sum + a[0] * b[1] - b[0] * a[1], 0);

/** The middle of a shape's area (not of its corners). */
function middle(ring: Point[]): Point {
  let [x, y, area] = [0, 0, 0];
  for (const [p, q] of sides(ring)) {
    const part = p[0] * q[1] - q[0] * p[1];
    area += part;
    x += (p[0] + q[0]) * part;
    y += (p[1] + q[1]) * part;
  }
  return area === 0 ? ring[0] : [x / (3 * area), y / (3 * area)];
}

function inside([x, y]: Point, ring: Point[]): boolean {
  let hit = false;
  for (const [a, b] of sides(ring)) if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  return hit;
}

function toLine([x, y]: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

type Block = { id: string; type: string; floors: number; ring: Point[]; at: Point };

export type CampusPicture = {
  shapes: PictureShape[];
  /** The campus outline's box on the picture, in meters. */
  box: { minX: number; maxX: number; minY: number; maxY: number };
  /** [longitude, latitude] → the picture, in meters. */
  lay: (position: Point) => Point;
  /** The top of a building, for its name. */
  top: (buildingId: string) => Point | null;
};

type Parts = { campus: Point[]; blocks: Block[]; ways: { gate: boolean; line: Point[] }[]; trees: Point[]; toMeters: (position: Point) => Point };
const parts = new WeakMap<CampusMap, Parts | null>();

/** The campus in meters (y up), and where trees can stand: a fixed set of spots on the free grass. */
function partsOf(map: CampusMap): Parts | null {
  if (parts.has(map)) return parts.get(map)!;
  const projection = projectionFor(map);
  const campus = map.buildings.find((b) => b.type === 'campus');
  if (!projection || !campus) {
    parts.set(map, null);
    return null;
  }
  const toMeters = (position: Point): Point => {
    const [x, y] = projection.project(position);
    return [x, -y];
  };
  const open = (ring: Point[]) => (ring.length > 1 && ring[0][0] === ring.at(-1)![0] && ring[0][1] === ring.at(-1)![1] ? ring.slice(0, -1) : ring).map(toMeters);
  const floors = new Map<string, number>(map.nav.buildings.features.map((f) => [f.properties.id, Number(f.properties.floors) || 1]));
  const ground = open(campus.ring);
  const blocks = map.buildings
    .filter((b) => b.type !== 'campus')
    .map((b) => {
      const ring = open(b.ring);
      return { id: b.id, type: b.type, floors: floors.get(b.id) ?? 1, ring, at: middle(ring) };
    });
  const ways = map.paths.filter((p) => p.floor === 1).map((p) => ({ gate: p.type === 'gate', line: p.line.map(toMeters) }));

  const [width, height] = [projection.box.maxX - projection.box.minX, projection.box.maxY - projection.box.minY];
  const trees: Point[] = [];
  for (let i = 0; i < 700 && trees.length < 34; i++) {
    const p: Point = [((i * 73.13) % width) - width / 2, ((i * 41.77) % height) - height / 2];
    const free =
      inside(p, ground) &&
      sides(ground).every(([a, b]) => toLine(p, a, b) >= 3) &&
      blocks.every((b) => !inside(p, b.ring) && sides(b.ring).every(([a, c]) => toLine(p, a, c) >= 5)) &&
      ways.every((w) => w.line.slice(1).every((q, n) => toLine(p, w.line[n], q) >= 4)) &&
      trees.every((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) >= 8);
    if (free) trees.push(p);
  }
  const made = { campus: ground, blocks, ways, trees, toMeters };
  parts.set(map, made);
  return made;
}

// The open field and a court are flat; a guard post still gets walls.
const isFlat = (block: Block) => block.type === 'evacuation' || (block.type === 'facility' && Math.abs(signedArea(block.ring)) / 2 > 120);

/** The picture, turned by `turn` degrees and seen from the side (`tilt`: 1 is from above). `lit`: the building in gold. */
export function campusPicture(map: CampusMap, { look, lit, turn = 130, tilt = 0.72 }: { look: PictureLook; lit?: string | null; turn?: number; tilt?: number }): CampusPicture | null {
  const campus = partsOf(map);
  if (!campus) return null;
  const L = LOOKS[look];
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const lay = ([x, y]: Point): Point => [x * c - y * s, -(x * s + y * c) * tilt];

  const ground = campus.campus.map(lay);
  const shapes: PictureShape[] = [];
  if (look === 'scene') shapes.push({ key: 'edge', d: path(ground.map(([x, y]) => [x, y + 3])), fill: '#7FAE68' });
  shapes.push({ key: 'ground', d: path(ground), fill: L.ground, stroke: L.ground, width: 3 });
  for (const b of campus.blocks.filter((block) => isFlat(block))) shapes.push({ key: b.id, d: path(b.ring.map(lay)), fill: b.type === 'evacuation' ? L.evacuation : L.court });
  for (const gate of [false, true]) {
    const d = campus.ways
      .filter((w) => w.gate === gate)
      .map((w) => path(w.line.map(lay), false))
      .join('');
    if (d) shapes.push({ key: gate ? 'gates' : 'ways', d, stroke: gate ? L.gate : L.way, width: gate ? 4.4 : 3.6 });
  }
  return { shapes: [...shapes, ...standing(campus, L, look, lay, lit)], box: boxOf(ground), lay: (position) => lay(campus.toMeters(position)), top: topOf(campus, lay, look) };
}

const riseOf = (block: Block, look: PictureLook) => block.floors * FLOOR + (look === 'scene' ? 1.6 : 0);

function topOf(campus: Parts, lay: (p: Point) => Point, look: PictureLook) {
  return (id: string): Point | null => {
    const block = campus.blocks.find((b) => b.id === id);
    if (!block) return null;
    const [x, y] = lay(block.at);
    return [x, y - riseOf(block, look)];
  };
}

/** Buildings and trees, the furthest first, so the near ones stand in front. */
function standing(campus: Parts, L: (typeof LOOKS)[PictureLook], look: PictureLook, lay: (p: Point) => Point, lit?: string | null): PictureShape[] {
  const things: { y: number; shapes: PictureShape[] }[] = [];
  for (const b of campus.blocks.filter((block) => !isFlat(block))) {
    let ring = b.ring.map(lay);
    if (signedArea(ring) < 0) ring = [...ring].reverse();
    const up = riseOf(b, look);
    const color = lit === b.id ? LIT : L;
    const walls = { light: '', dark: '' };
    let panes = '';
    for (const [p, q] of sides(ring)) {
      const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
      if (dx >= 0) continue; // looks away from us
      walls[dy > 0 ? 'light' : 'dark'] += path([p, q, [q[0], q[1] - up], [p[0], p[1] - up]]);
      const count = Math.floor(Math.hypot(dx, dy) / 5);
      for (let floor = 0; floor < b.floors; floor++)
        for (let n = 0; n < count; n++) {
          const [t, w, y] = [(n + 0.3) / count, 0.4 / count, floor * FLOOR + 1.6];
          const at = (share: number, high: number): Point => [p[0] + dx * share, p[1] + dy * share - high];
          panes += path([at(t, y), at(t + w, y), at(t + w, y + 1.7), at(t, y + 1.7)]);
        }
    }
    const shapes: PictureShape[] = [];
    if (walls.dark) shapes.push({ key: `${b.id}-dark`, d: walls.dark, fill: color.dark, stroke: color.dark, width: 0.3 });
    if (walls.light) shapes.push({ key: `${b.id}-light`, d: walls.light, fill: color.light, stroke: color.light, width: 0.3 });
    if (panes && L.window) shapes.push({ key: `${b.id}-panes`, d: panes, fill: lit === b.id ? '#7A5629' : L.window });
    shapes.push({ key: `${b.id}-roof`, d: path(ring.map(([x, y]) => [x, y - up])), fill: color.roof, stroke: color.edge, width: 0.5 });
    things.push({ y: middle(ring)[1], shapes });
  }
  if (look === 'scene')
    campus.trees.forEach((tree, i) => {
      const [x, y] = lay(tree);
      const size = 1 + ((tree[0] + 100) % 5) / 12;
      const at = (dx: number, dy: number) => `${(x + dx * size).toFixed(1)} ${(y + dy * size).toFixed(1)}`;
      things.push({
        y,
        shapes: [
          { key: `tree${i}`, d: `M${at(0, -9)}L${at(3.2, -2.5)}L${at(-3.2, -2.5)}Z`, fill: '#2F6B3C' },
          { key: `tree${i}-lit`, d: `M${at(0, -9)}L${at(0, -2.5)}L${at(-3.2, -2.5)}Z`, fill: '#3E8250' },
        ],
      });
    });
  return things.sort((a, b) => a.y - b.y).flatMap((thing) => thing.shapes);
}

function boxOf(points: Point[]) {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
