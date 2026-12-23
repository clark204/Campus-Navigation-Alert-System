// The walking student (the drawing is in partials/walking-student). The steps follow the distance walked, so the feet don't
// slide, and `pace` (0 standing to 1 walking) blends into standing and looking at the phone.
const TURN = Math.PI * 2;
const LONGEST_WALK_MS = 3500;
const MS_PER_STRIDE = 88;

export function createStudent(svg) {
    const part = (name) => svg.querySelector(`[data-part="${name}"]`);
    const [body, backThigh, backShin, frontThigh, frontShin, backArm, backHand, frontArm, frontHand, head] = [
        'body', 'back-thigh', 'back-shin', 'front-thigh', 'front-shin', 'back-arm', 'back-hand', 'front-arm', 'front-hand', 'head',
    ].map(part);
    // Angles in degrees, forward is positive (the drawing faces right, where forward is counterclockwise).
    const turn = (el, degrees, x, y) => el.setAttribute('transform', `rotate(${(-degrees).toFixed(1)} ${x} ${y})`);

    const leg = (thigh, shin, step, pace) => {
        turn(thigh, pace * (25 * Math.sin(step) + 3), 0, -46);
        turn(shin, -pace * (8 + 46 * Math.max(0, Math.cos(step))), 0, -24);
    };

    return {
        // `strides`: full steps (left and right) taken so far.
        pose(strides, pace, facing) {
            const step = strides * TURN;
            leg(frontThigh, frontShin, step, pace);
            leg(backThigh, backShin, step + Math.PI, pace);
            turn(backArm, pace * 24 * Math.sin(step) - 4, 0, -76);
            turn(backHand, 8 + pace * 14, 0, -61);
            turn(frontArm, pace * -18 * Math.sin(step) + (1 - pace) * 14, 0, -76);
            turn(frontHand, 24 + (1 - pace) * 72, 0, -61);
            turn(head, (1 - pace) * -10, 1, -84);
            body.setAttribute('transform', `translate(0 ${(pace * (1 - Math.cos(2 * step)) * 0.9).toFixed(2)})`);
            svg.style.transform = `scaleX(${facing})`;
        },
    };
}

/**
 * Walks a student along a road (the portal's day line, the admin's two weeks): returns `walkTo(spot)`. `place(spot)` puts them
 * there, `stride` is how far one full step goes and `from` where they stand first. They are simply there when they already
 * were, or for people who asked for less motion.
 */
export function createRoadWalk(svg, { stride, from, place }) {
    const student = createStudent(svg);
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let shown = from;
    let frame = 0;
    const stand = (spot, pace, facing) => {
        shown = spot;
        place(spot);
        student.pose(spot / stride, pace, facing);
    };

    return (spot) => {
        cancelAnimationFrame(frame);
        if (still.matches || spot === shown) {
            stand(spot, 0, 1);
            return;
        }
        const start = shown;
        const began = performance.now();
        const time = Math.min(LONGEST_WALK_MS, 900 + (Math.abs(spot - start) / stride) * MS_PER_STRIDE);
        const step = (at) => {
            const done = Math.max(0, Math.min(1, (at - began) / time));
            const eased = done < 0.5 ? 2 * done * done : 1 - (2 - 2 * done) ** 2 / 2;
            stand(start + (spot - start) * eased, Math.min(1, (1 - done) * 8), spot < start ? -1 : 1);
            if (done < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
    };
}
