// The campus drawn on a canvas from the real footprints (`campus` is campus-data.js's campusFrom): the buildings rise,
// then the walking route draws itself.
// new CampusModel(canvas, campus, { theme, inset: (w, h) => ({ l, t, r, b }), onFrame, onPick }); .go(points, buildingId); .wayOut(points)
// zoom() is how far it may move in on a short route (1 = always show the whole campus).
// It only animates when something changes, so a resting page costs no battery. No library.
const FLOOR = 6.5; // meters per floor on screen: taller than real, so floors can be told apart

export class CampusModel {
    constructor(canvas, campus, { theme, inset, rotation = 3.4, tilt = 0.72, zoom = () => 1, onFrame = () => {}, onPick = null }) {
        Object.assign(this, { canvas, campus, theme, inset, rotation, tilt, zoom, onFrame, onPick, ctx: canvas.getContext('2d') });
        this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const [gx, gy] = campus.gate.at;
        this.blocks = campus.blocks.map((b) => {
            const c = b.ring.reduce((a, p) => [a[0] + p[0] / b.ring.length, a[1] + p[1] / b.ring.length], [0, 0]);
            const area = b.ring.reduce((a, p, i) => { const q = b.ring[(i + 1) % b.ring.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
            return { ...b, c, ring: area < 0 ? [...b.ring].reverse() : b.ring, height: b.floors * FLOOR, delay: 350 + Math.hypot(c[0] - gx, c[1] - gy) * 5 };
        });
        this.trees = this.plant();
        this.born = null;
        this.route = null;
        new ResizeObserver(() => this.wake()).observe(canvas);
        new IntersectionObserver(([e]) => {
            this.visible = e.isIntersecting;
            if (e.isIntersecting) { this.born ??= performance.now(); this.wake(); }
        }, { threshold: 0.15 }).observe(canvas);
        this.bind();
    }

    // Pine trees on the open ground (decoration only, kept off buildings, paths and the marked areas).
    plant() {
        let seed = 7;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const inside = (ring, [x, y]) => ring.reduce((hit, [ax, ay], i) => {
            const [bx, by] = ring[(i + 1) % ring.length];
            return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !hit : hit;
        }, false);
        const toLine = ([x, y], [ax, ay], [bx, by]) => {
            const l = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
            const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l));
            return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
        };
        const nearRing = (ring, p, d) => ring.some((a, n) => toLine(p, a, ring[(n + 1) % ring.length]) < d);
        const solid = [...this.campus.blocks, ...this.campus.areas];
        const trees = [];
        for (let i = 0; i < 900 && trees.length < 34; i++) {
            const p = [rnd() * 210 - 105, rnd() * 160 - 80];
            if (!inside(this.campus.ground, p) || trees.some((t) => Math.hypot(t.c[0] - p[0], t.c[1] - p[1]) < 7)) continue;
            if (solid.some((b) => inside(b.ring, p) || nearRing(b.ring, p, 4)) || nearRing(this.campus.ground, p, 3)) continue;
            if (this.campus.walkways.some((w) => w.line.some((a, n) => n && toLine(p, w.line[n - 1], a) < 3.5))) continue;
            trees.push({ c: p, size: 5 + rnd() * 3, delay: 700 + rnd() * 700 });
        }
        return trees;
    }

    bind() {
        const c = this.canvas;
        let start = null;
        c.addEventListener('pointerdown', (e) => { start = { x: e.clientX, r: this.rotation, moved: false }; });
        addEventListener('pointermove', (e) => {
            if (!start) return;
            const dx = e.clientX - start.x;
            if (Math.abs(dx) > 5) start.moved = true;
            if (start.moved) { this.rotation = start.r + dx * 0.005; this.wake(); }
        });
        addEventListener('pointerup', (e) => {
            if (start && !start.moved && e.target === c && this.onPick) {
                const box = c.getBoundingClientRect();
                const hit = this.hit(e.clientX - box.left, e.clientY - box.top);
                if (hit) this.onPick(hit);
            }
            start = null;
        });
        addEventListener('pointercancel', () => (start = null));
        c.addEventListener('mousemove', (e) => { if (!start && this.onPick) c.style.cursor = this.hit(e.offsetX, e.offsetY) ? 'pointer' : 'grab'; });
    }

    // The canvas keeps its pixel-ratio transform after drawing, so the point is given in canvas pixels.
    hit(x, y) { return [...(this.shapes ?? [])].reverse().find((s) => this.ctx.isPointInPath(s.path, x * this.dpr, y * this.dpr))?.block; }

    wayOut(points) { this.danger = points[0]; this.go(points, null); }

    go(points, buildingId) {
        let total = 0;
        const along = points.map((p, i) => (total += i ? Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) + Math.abs(p[2] - points[i - 1][2]) * 6 : 0));
        this.route = { points, along, total, buildingId, start: this.born === null ? null : Math.max(performance.now(), this.born + 1500) };
        this.wake();
    }

    wake() {
        if (this.frame || this.visible === false) return;
        this.frame = requestAnimationFrame((t) => { this.frame = 0; if (this.draw(t)) this.wake(); });
    }

    spin(x, y) {
        const [c, s] = [Math.cos(this.rotation), Math.sin(this.rotation)];
        return [x * c - y * s, x * s + y * c];
    }

    // Campus meters (z up) → canvas pixels.
    at(x, y, z = 0) {
        const [rx, ry] = this.spin(x, y);
        return [this.cx + rx * this.k, this.cy - (ry * this.tilt + z * Math.sqrt(1 - this.tilt ** 2)) * this.k];
    }

    trace(points) {
        const p = new Path2D();
        points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
        p.closePath();
        return p;
    }

    fit(now) {
        const { clientWidth: w, clientHeight: h } = this.canvas;
        this.dpr = Math.min(devicePixelRatio, 2);
        const [pw, ph] = [Math.round(w * this.dpr), Math.round(h * this.dpr)];
        if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
        const pad = this.inset(w, h);
        const view = (points) => {
            const pts = points.map((p) => this.spin(p[0], p[1]));
            const xs = pts.map((p) => p[0]);
            const ys = pts.map((p) => p[1] * this.tilt);
            const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys) + 14];
            return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: Math.min((w - pad.l - pad.r) / (x1 - x0), (h - pad.t - pad.b) / (y1 - y0)) };
        };
        // Move in on the route once it starts, so a short walk isn't a tiny line.
        const whole = view(this.campus.ground);
        let goal = whole;
        if (this.route?.start && (this.still || now >= this.route.start)) {
            const near = view(this.route.points);
            const k = Math.max(whole.k, Math.min(near.k, whole.k * this.zoom()));
            const part = Math.min(1, (k / whole.k - 1) / 0.25);
            goal = { k, x: whole.x + (near.x - whole.x) * part, y: whole.y + (near.y - whole.y) * part };
        }
        const ease = this.still || !this.view ? 1 : 1 - Math.exp(-Math.min(50, now - this.last) / 260);
        this.last = now;
        this.view ??= { ...goal };
        for (const key of ['x', 'y', 'k']) this.view[key] += (goal[key] - this.view[key]) * ease;
        this.moving = Math.abs(goal.k / this.view.k - 1) > 0.002 || Math.hypot(goal.x - this.view.x, goal.y - this.view.y) > 0.1;
        this.k = this.view.k;
        this.cx = pad.l + (w - pad.l - pad.r) / 2 - this.view.x * this.k;
        this.cy = pad.t + (h - pad.t - pad.b) / 2 + this.view.y * this.k;
    }

    line(points, along, upTo, color, width, dash = []) {
        const { ctx } = this;
        const height = (p) => ((p[2] ?? 1) - 1) * FLOOR;
        ctx.beginPath();
        for (let i = 0; i < points.length; i++) {
            const p = points[i];
            if (along[i] <= upTo) { const [x, y] = this.at(p[0], p[1], height(p)); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); continue; }
            const q = points[i - 1];
            const t = (upTo - along[i - 1]) / (along[i] - along[i - 1] || 1);
            ctx.lineTo(...this.at(q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t, height(q) + (height(p) - height(q)) * t));
            break;
        }
        ctx.setLineDash(dash);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
        ctx.setLineDash([]);
    }

    draw(now) {
        if (!this.canvas.clientWidth || this.born === null) return false;
        this.fit(now);
        const { ctx, theme: c, k } = this;
        const age = this.still ? 1e6 : now - this.born;
        const step = (delay, length) => Math.max(0, Math.min(1, (age - delay) / length));
        const out = (t) => 1 - (1 - t) ** 3;
        const back = (t) => (t === 0 || t === 1 ? t : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2);
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, this.canvas.clientWidth, this.canvas.clientHeight);
        ctx.lineJoin = ctx.lineCap = 'round';

        // Ground, with a thin edge so it reads as a model on a table.
        ctx.globalAlpha = out(step(0, 500));
        ctx.fillStyle = c.groundEdge;
        ctx.fill(this.trace(this.campus.ground.map((p) => this.at(...p, -3.5))));
        ctx.fillStyle = c.ground;
        ctx.fill(this.trace(this.campus.ground.map((p) => this.at(...p))));
        for (const a of this.campus.areas) {
            ctx.fillStyle = a.type === 'evacuation' ? c.evacuation : c.court;
            ctx.fill(this.trace(a.ring.map((p) => this.at(...p))));
        }
        ctx.globalAlpha = 1;

        const paths = out(step(250, 900));
        for (const w of this.campus.walkways) {
            let total = 0;
            const along = w.line.map((p, i) => (total += i ? Math.hypot(p[0] - w.line[i - 1][0], p[1] - w.line[i - 1][1]) : 0));
            this.line(w.line, along, total * paths, w.type === 'gate' ? c.gate : c.path, 3.4 * k);
        }

        const r = this.route;
        let progress = 0;
        if (r) {
            r.start ??= this.born + 1500;
            const t = this.still ? 1 : Math.max(0, Math.min(1, (now - r.start) / (700 + r.total * 8)));
            progress = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
            if (progress > 0) {
                this.line(r.points, r.along, r.total * progress, c.routeEdge, 3.8 * k);
                this.line(r.points, r.along, r.total * progress, c.route, 2.4 * k);
            }
        }
        if (this.danger) {
            const [x, y] = this.at(this.danger[0], this.danger[1]);
            const beat = this.still ? 0 : Math.max(0, Math.sin((Math.min(age, 4200) / 350) * (Math.PI / 2))) * 0.12;
            ctx.beginPath();
            ctx.ellipse(x, y, 20 * k * (1 + beat), 20 * k * this.tilt * (1 + beat), 0, 0, 7);
            ctx.fillStyle = 'rgb(190 24 32 / .8)';
            ctx.fill();
        }

        // Buildings and trees, back to front.
        this.shapes = [];
        const depth = (o) => Math.min(...(o.ring ?? [o.c]).map((p) => this.spin(...p)[1]));
        for (const o of [...this.blocks, ...this.trees].sort((a, b) => depth(b) - depth(a))) {
            const up = back(step(o.delay, 650));
            if (up <= 0) continue;
            if (o.ring) this.building(o, up, r?.buildingId === o.id ? Math.max(0, progress * 3 - 2) : 0);
            else this.tree(o, up);
        }

        // Where a building hides the route, it still shows through.
        if (r && progress > 0) {
            ctx.globalAlpha = 0.9;
            this.line(r.points, r.along, r.total * progress, c.route, 1.6 * k, [2.6 * k, 3.4 * k]);
            ctx.globalAlpha = 1;
            const [gx, gy] = this.at(...r.points[0].slice(0, 2));
            ctx.beginPath();
            ctx.arc(gx, gy, 6, 0, 7);
            ctx.fillStyle = '#fff';
            ctx.strokeStyle = c.routeEdge;
            ctx.lineWidth = 3;
            ctx.fill();
            ctx.stroke();
        }
        const end = r?.points.at(-1);
        this.onFrame({
            progress,
            start: r && this.at(...r.points[0].slice(0, 2)),
            end: end && this.at(end[0], end[1], (end[2] - 1) * FLOOR + (this.danger ? 0 : 5)),
        });
        return this.moving || age < 2400 || (r && progress < 1) || (this.danger && age < 4300);
    }

    tree({ c: spot, size }, up) {
        const { ctx, theme: c } = this;
        const [x, y] = this.at(...spot);
        const s = size * this.k * up;
        ctx.fillStyle = c.shade;
        ctx.beginPath();
        ctx.ellipse(x, y, s * 0.42, s * 0.42 * this.tilt, 0, 0, 7);
        ctx.fill();
        for (const [dy, w, color] of [[0, 0.4, c.treeDark], [0.45, 0.31, c.tree]]) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(x - s * w, y - s * (dy + 0.12));
            ctx.lineTo(x + s * w, y - s * (dy + 0.12));
            ctx.lineTo(x, y - s * (dy + 0.95));
            ctx.fill();
        }
    }

    building(o, up, lit) {
        const { ctx, theme: c, k } = this;
        const h = o.height * up;
        o.ring.forEach((p, i) => {
            const q = o.ring[(i + 1) % o.ring.length];
            const [n0, n1] = this.spin(q[1] - p[1], p[0] - q[0]);
            if (n1 >= 0) return; // this wall faces away
            const len = Math.hypot(n0, n1);
            ctx.fillStyle = n0 / len > 0.25 ? c.wallDark : n0 / len < -0.55 ? c.wallLight : c.wall;
            ctx.fill(this.trace([this.at(...p), this.at(...q), this.at(...q, h), this.at(...p, h)]));
            // The dark band along the foot of the campus walls, then the windows.
            const foot = Math.min(h, 1);
            ctx.fillStyle = c.band;
            ctx.fill(this.trace([this.at(...p), this.at(...q), this.at(...q, foot), this.at(...p, foot)]));
            if (up < 0.98 || k < 1.6) return;
            const count = Math.floor(len / 5);
            const mix = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
            ctx.fillStyle = c.window;
            for (let f = 0; f < o.floors; f++) {
                for (let n = 0; n < count; n++) {
                    const [a, b, z] = [mix((n + 0.28) / count), mix((n + 0.72) / count), f * FLOOR];
                    ctx.fill(this.trace([this.at(...a, z + 2.3), this.at(...b, z + 2.3), this.at(...b, z + 4.8), this.at(...a, z + 4.8)]));
                }
            }
        });
        const roof = this.trace(o.ring.map((p) => this.at(...p, h)));
        ctx.fillStyle = c.roof;
        ctx.fill(roof);
        if (lit > 0) { ctx.globalAlpha = lit; ctx.fillStyle = c.roofChosen; ctx.fill(roof); ctx.globalAlpha = 1; }
        ctx.strokeStyle = c.roofEdge;
        ctx.lineWidth = 1;
        ctx.stroke(roof);
        this.shapes.push({ block: o, path: roof });
    }
}
