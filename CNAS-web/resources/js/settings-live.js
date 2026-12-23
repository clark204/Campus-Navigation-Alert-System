// What moves on portal Settings (portal/settings-page, css/settings.css): the side a panel comes from, the ID card on its
// lanyard, the alert drawings, the password rules and the spoken sample. The page works the same without it.
import { createStudent } from './campus-walk/student.js';
import { Voice } from './navigation/voice.js';

const HARDEST_SWING = 28; // degrees
const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

/** One step of a spring: `value` is pulled to `target`, `drag` takes the speed out. `dt` in seconds. */
export function springStep({ value, speed }, target, { pull, drag }, dt) {
    const next = speed + (pull * (target - value) - drag * speed) * dt;
    return { value: value + next * dt, speed: next };
}

/** Which rules a new password meets: the same as Password::defaults() (AppServiceProvider) and "confirmed". */
export function passwordRules(password, again) {
    return {
        length: [...password].length >= 8,
        letter: /\p{L}/u.test(password),
        number: /\p{N}/u.test(password),
        match: password !== '' && password === again,
    };
}

function initPanels(tablist, panels) {
    const order = [...tablist.querySelectorAll('[role="tab"]')].map((tab) => tab.getAttribute('aria-controls'));
    let open = order.findIndex((id) => !document.getElementById(id).hidden);
    order.forEach((id, index) => {
        document.getElementById(id).addEventListener('settings:tab-shown', () => {
            if (index !== open) panels.style.setProperty('--from', index > open ? '1' : '-1');
            open = index;
        });
    });
}

function initBadge(badge, panel) {
    const swing = badge.querySelector('[data-badge-swing]');
    const card = badge.querySelector('[data-badge-card]');
    const still = { value: 0, speed: 0 };
    let [turn, drop, tiltX, tiltY] = [still, still, still, still];
    let aim = { x: 0, y: 0 };
    let held = null; // the angle between the finger and the card when it was picked up
    let heldAt = 0;
    let frame = 0;
    let last = 0;

    const draw = () => {
        swing.style.setProperty('--swing', `${turn.value.toFixed(2)}deg`);
        swing.style.setProperty('--drop', `${drop.value.toFixed(1)}px`);
        card.style.setProperty('--tilt-x', `${tiltX.value.toFixed(2)}deg`);
        card.style.setProperty('--tilt-y', `${(tiltY.value + turn.value * 0.5).toFixed(2)}deg`);
    };
    const moving = ({ value, speed }, target = 0) => Math.abs(value - target) > 0.05 || Math.abs(speed) > 0.4;
    const tick = (now) => {
        // Small fixed steps, so a slow frame can't throw the card.
        for (let left = Math.min((now - last) / 1000, 0.05); left > 0; left -= 0.008) {
            const dt = Math.min(left, 0.008);
            turn = held === null ? springStep(turn, 0, { pull: 42, drag: 2.1 }, dt) : springStep(turn, heldAt, { pull: 500, drag: 40 }, dt);
            drop = springStep(drop, 0, { pull: 130, drag: 11 }, dt);
            tiltX = springStep(tiltX, aim.y, { pull: 120, drag: 14 }, dt);
            tiltY = springStep(tiltY, aim.x, { pull: 120, drag: 14 }, dt);
        }
        last = now;
        draw();
        const busy = held !== null || moving(turn) || moving(drop) || moving(tiltX, aim.y) || moving(tiltY, aim.x);
        frame = busy && !panel.hidden ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
        if (frame) return;
        last = performance.now();
        frame = requestAnimationFrame(tick);
    };
    const enter = () => {
        [turn, drop, tiltX, tiltY] = [{ value: -16, speed: 0 }, { value: -260, speed: 0 }, still, still];
        draw();
        wake();
    };

    // The angle of the pointer from the peg, straight down is 0.
    const angleOf = (event) => {
        const box = badge.getBoundingClientRect();
        return (-Math.atan2(event.clientX - (box.left + box.width / 2), Math.max(40, event.clientY - box.top)) * 180) / Math.PI;
    };
    card.addEventListener('pointermove', (event) => {
        const box = badge.getBoundingClientRect();
        const [x, y] = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
        card.style.setProperty('--light-x', `${(x * 100).toFixed(1)}%`);
        card.style.setProperty('--light-y', `${(y * 100).toFixed(1)}%`);
        if (held !== null) heldAt = clamp(angleOf(event) - held, HARDEST_SWING);
        else if (event.pointerType === 'mouse') {
            aim = { x: (x - 0.5) * 22, y: (0.5 - y) * 16 };
            // Brushing past gives it a small push.
            turn = { ...turn, speed: clamp(turn.speed - event.movementX * 0.35, 60) };
        }
        wake();
    });
    card.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        card.setPointerCapture(event.pointerId);
        held = angleOf(event) - turn.value;
        heldAt = turn.value;
        badge.setAttribute('data-badge-held', '');
        wake();
    });
    const letGo = () => {
        held = null;
        badge.removeAttribute('data-badge-held');
        wake();
    };
    for (const name of ['pointerup', 'pointercancel']) card.addEventListener(name, letGo);
    card.addEventListener('pointerleave', () => {
        aim = { x: 0, y: 0 };
        wake();
    });

    badge.setAttribute('data-badge-live', '');
    panel.addEventListener('settings:tab-shown', () => {
        if (!frame) enter();
    });
    if (!panel.hidden) enter();
}

function initDemos(list, button) {
    // `from` skips the wait for its turn (ms).
    const play = (demo, from = 0) => demo.getAnimations({ subtree: true }).forEach((animation) => {
        animation.cancel();
        animation.play();
        animation.currentTime = from;
    });
    const demos = [...list.querySelectorAll('[data-demo]')];
    // On a phone the later ones are below the screen: one that already played there plays again when it is scrolled to.
    const seen = new IntersectionObserver((entries) => entries.filter((entry) => entry.isIntersecting).forEach(({ target }) => {
        const turn = parseFloat(target.style.getPropertyValue('--at')) * 1000;
        if (target.getAnimations({ subtree: true }).some((animation) => animation.currentTime > turn)) play(target, turn - 150);
    }), { threshold: 0.6 });
    demos.forEach((demo) => seen.observe(demo));
    button.hidden = false;
    button.addEventListener('click', () => demos.forEach((demo) => play(demo)));
}

function initPasswordRules(form) {
    const [password, again] = ['password', 'password_confirmation'].map((name) => form.elements.namedItem(name));
    const show = () => {
        const met = passwordRules(password.value, again.value);
        for (const rule of form.querySelectorAll('[data-rule]')) {
            rule.toggleAttribute('data-met', met[rule.dataset.rule]);
            rule.querySelector('[data-rule-done]').hidden = !met[rule.dataset.rule];
        }
    };
    form.addEventListener('input', show);
    show();
}

function initVoiceSample(sample, still) {
    const voice = new Voice();
    if (!voice.supported) return;
    const button = sample.querySelector('[data-voice-sample-play]');
    const figure = sample.querySelector('[data-voice-sample-student]');
    const student = createStudent(figure.querySelector('svg'));
    let frame = 0;
    student.pose(0, 0, 1);

    const stop = () => {
        cancelAnimationFrame(frame);
        sample.removeAttribute('data-speaking');
    };
    const walk = () => {
        const start = performance.now();
        const step = (now) => {
            const t = Math.min((now - start) / 3200, 1);
            figure.style.setProperty('--walk', t.toFixed(4));
            student.pose(t * 4.5, Math.min(1, t * 12, (1 - t) * 12), 1);
            if (t < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
    };
    button.addEventListener('click', () => {
        stop();
        voice.silence();
        const words = voice.utterance(sample.querySelector('[data-voice-sample-words]').textContent.trim());
        // Only for this press: "Voice directions" itself stays as it is.
        words.addEventListener('end', () => sample.removeAttribute('data-speaking'));
        words.addEventListener('error', () => sample.removeAttribute('data-speaking'));
        sample.setAttribute('data-speaking', '');
        speechSynthesis.speak(words);
        if (!still.matches) walk();
    });
    addEventListener('pagehide', () => voice.silence());
    sample.hidden = false;
}

export function initSettingsLive(root) {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const find = (selector) => root.querySelector(selector);
    initPanels(find('[data-settings-tabs]'), find('[data-settings-panels]'));
    initPasswordRules(find('[data-password-form]'));
    initVoiceSample(find('[data-voice-sample]'), still);
    if (still.matches) return;
    initBadge(find('[data-badge]'), document.getElementById('profile'));
    initDemos(find('[data-demos]'), find('[data-demo-replay]'));
}
