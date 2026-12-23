// "Ask TCC NAV" (partials/assistant, docs/assistant.md): the top bar's button and the chat panel. Every text from the
// server is set with textContent, never as HTML. Questions go to /assistant/messages; nothing else is ever sent except
// a concern draft, and only when the user taps "Send" on its card (the existing POST /concerns).
import { actionHref, counterText, failure, severityTone } from './assistant-state.js';

// Room for the panel beside the page: from here it doesn't cover anything. Narrower, it is a drawer over the page.
const BESIDE = '(min-width: 96rem)';

const TONES = {
    alarm: { strip: 'bg-alarm', chip: 'bg-alarm text-white', border: 'border-alarm/40' },
    secondary: { strip: 'bg-secondary', chip: 'bg-secondary text-primary', border: 'border-secondary/50' },
    primary: { strip: 'bg-primary', chip: 'bg-primary text-white', border: 'border-primary/30' },
};

/** A tiny element builder: el('p', 'class names', 'text', [children]). */
function el(tag, className = '', text = null, children = []) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== null && text !== undefined) node.textContent = text;
    children.filter(Boolean).forEach((child) => node.append(child));
    return node;
}

function icon(paths, className = 'size-4') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', className);
    paths.forEach((d) => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', d);
        svg.append(path);
    });
    return svg;
}

const ICONS = {
    route: ['M5 19c3-1 3-6 7-7s4-6 7-7', 'M16 5h3v3'],
    page: ['M9 6l6 6-6 6'],
    call: ['M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2'],
};

export function initAssistant(root) {
    const panel = root.querySelector('[data-assistant-panel]');
    const launcher = document.querySelector('[data-assistant-open]'); // in the top bar
    const scroller = root.querySelector('[data-assistant-scroll]');
    const thread = root.querySelector('[data-assistant-thread]');
    const intro = root.querySelector('[data-assistant-intro]');
    const chips = root.querySelector('[data-assistant-chips]');
    const alertSlot = root.querySelector('[data-assistant-alert]');
    const form = root.querySelector('[data-assistant-form]');
    const input = root.querySelector('[data-assistant-input]');
    const send = root.querySelector('[data-assistant-send]');
    const counter = root.querySelector('[data-assistant-counter]');
    const clear = root.querySelector('[data-assistant-clear]');

    const links = { navigate: root.dataset.navigateUrl, pages: JSON.parse(root.dataset.pages || '{}') };
    const csrf = document.querySelector('meta[name="csrf-token"]')?.content ?? '';
    const phone = window.matchMedia('(max-width: 639.98px)');
    const beside = window.matchMedia(BESIDE);
    let maxLength = Number(input.maxLength) || 500;
    let loaded = false;
    let busy = false;

    const request = async (url, { method = 'GET', body } = {}) => {
        let response;
        try {
            response = await fetch(url, {
                method,
                credentials: 'same-origin',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf, 'X-Requested-With': 'XMLHttpRequest' },
                body: body ? JSON.stringify(body) : undefined,
            });
        } catch {
            return { status: 0, body: null };
        }
        const json = await response.json().catch(() => null);
        return { status: response.status, ok: response.ok, body: json };
    };

    const scrollToEnd = () => {
        scroller.scrollTop = scroller.scrollHeight;
    };

    // ---------- Cards (server data, drawn as text)
    const alertCard = (alert, { pinned = false } = {}) => {
        const tone = TONES[severityTone(alert.severity)];
        const chipsRow = el('div', 'flex flex-wrap items-center gap-1.5', null, [
            el('span', `rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone.chip}`, alert.severity_label),
            alert.is_drill ? el('span', 'rounded-full bg-bg-light px-2 py-0.5 text-[11px] font-semibold text-text-primary ring-1 ring-border', 'Drill') : null,
            alert.status !== 'active' ? el('span', 'rounded-full bg-safe-tint px-2 py-0.5 text-[11px] font-semibold text-safe', alert.resolution_label ?? 'Ended') : null,
            el('span', 'text-[11px] text-text-muted', 'Official alert from TCC'),
        ]);
        const body = el('div', 'space-y-1.5 p-3', null, [
            chipsRow,
            el('p', 'text-sm font-semibold [overflow-wrap:anywhere]', alert.title),
            alert.what_to_do ? el('p', 'rounded-lg bg-bg-light px-2.5 py-1.5 text-sm font-semibold whitespace-pre-line [overflow-wrap:anywhere]', alert.what_to_do) : null,
        ]);
        const rest = [alert.message, alert.instructions, alert.status !== 'active' ? alert.resolved_message : null].filter(Boolean);
        if (rest.length) {
            const texts = rest.map((text) => el('p', 'text-sm whitespace-pre-line text-text-primary [overflow-wrap:anywhere]', text));
            if (pinned) {
                const details = el('details', 'group text-sm', null, [el('summary', 'min-h-9 cursor-pointer py-1.5 text-xs font-semibold text-primary', 'Read the full alert'), el('div', 'space-y-1.5', null, texts)]);
                body.append(details);
            } else {
                texts.forEach((text) => body.append(text));
            }
        }
        return el('div', `overflow-hidden rounded-xl border bg-white ${tone.border}`, null, [el('div', `h-1 ${tone.strip}`), body]);
    };

    const classCard = (item) => el('div', 'rounded-xl border border-border bg-white p-3', null, [
        el('p', 'text-xs font-semibold text-secondary-hover', `${item.when === 'Now' ? 'Happening now' : item.when} · ${item.time}`),
        el('p', 'mt-0.5 text-sm font-semibold', item.section ? `${item.subject} · ${item.section}` : item.subject),
        el('p', 'text-sm text-text-muted', item.location ? `${item.room} — ${item.location}` : item.room),
    ]);

    const contactsCard = (contacts) => el('ul', 'divide-y divide-border overflow-hidden rounded-xl border border-border bg-white', null, contacts.map((contact) => {
        const link = el('a', 'flex min-h-12 items-center gap-3 px-3 py-2 transition hover:bg-bg-light', null, [
            el('span', 'grid size-8 shrink-0 place-items-center rounded-full bg-alarm/10 text-alarm', null, [icon(ICONS.call)]),
            el('span', 'min-w-0 flex-1', null, [
                el('span', 'block text-sm font-semibold', contact.name),
                el('span', 'block text-xs text-text-muted', contact.note ? `${contact.phone} · ${contact.note}` : contact.phone),
            ]),
        ]);
        link.href = contact.tel;
        return el('li', '', null, [link]);
    }));

    const draftCard = (draft) => {
        const card = el('form', 'space-y-2 rounded-xl border border-secondary/50 bg-white p-3');
        card.noValidate = true;
        const id = `assistant-draft-${Date.now()}`;
        const topic = el('select', 'mt-1 block min-h-11 w-full rounded-lg border border-border bg-white px-2 text-sm');
        topic.id = `${id}-topic`;
        draft.topics.forEach((option) => topic.append(new Option(option.label, option.value, false, option.value === draft.topic)));
        const message = el('textarea', 'mt-1 block w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm', draft.message);
        message.id = `${id}-message`;
        message.rows = 4;
        message.maxLength = 2000;
        const error = el('p', 'text-xs text-alarm', null);
        error.hidden = true;
        const submit = el('button', 'min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60', 'Send to the administrator');
        submit.type = 'submit';
        const discard = el('button', 'min-h-11 rounded-lg px-3 text-sm font-semibold text-text-muted transition hover:bg-bg-light hover:text-primary', 'Discard');
        discard.type = 'button';

        const topicLabel = el('label', 'block text-xs font-semibold text-text-muted', 'About');
        topicLabel.htmlFor = topic.id;
        const messageLabel = el('label', 'block text-xs font-semibold text-text-muted', 'Message');
        messageLabel.htmlFor = message.id;

        card.append(
            el('p', 'text-sm font-semibold', 'Draft for the administrator'),
            el('div', '', null, [topicLabel, topic]),
            el('div', '', null, [messageLabel, message]),
            error,
            el('div', 'flex flex-wrap items-center gap-2', null, [submit, discard]),
            el('p', 'text-[11px] text-text-muted', 'Nothing is sent until you tap Send. The reply goes to your account email.'),
        );

        discard.addEventListener('click', () => card.replaceWith(el('p', 'rounded-xl border border-dashed border-border px-3 py-2 text-xs text-text-muted', 'Draft discarded. Nothing was sent.')));
        card.addEventListener('submit', async (event) => {
            event.preventDefault();
            submit.disabled = true;
            error.hidden = true;
            const result = await request(root.dataset.concernUrl, { method: 'POST', body: { topic: topic.value, message: message.value } });
            if (result.ok) {
                card.replaceWith(el('div', 'flex items-start gap-2 rounded-xl bg-safe-tint px-3 py-2 text-sm text-safe', null, [
                    icon(['m5 12.5 4.5 4.5L19 7.5'], 'mt-0.5 size-4 shrink-0'),
                    el('span', '', result.body?.message ?? 'Sent to the administrator.'),
                ]));
                import('./toasts.js').then(({ showToast }) => showToast({ title: 'Sent to the administrator', body: result.body?.message ?? '' }));
                return;
            }
            const errors = result.body?.errors ?? {};
            error.textContent = errors.message?.[0] ?? errors.topic?.[0] ?? failure(result.status, result.body).message;
            error.hidden = false;
            submit.disabled = false;
        });
        return card;
    };

    const card = (item) => {
        switch (item.type) {
            case 'alert': return alertCard(item.alert);
            case 'class': return classCard(item.class);
            case 'contacts': return contactsCard(item.contacts);
            case 'concern_draft': return draftCard(item.draft);
            default: return null;
        }
    };

    const actionButtons = (actions) => {
        const buttons = actions.map((action) => {
            const href = actionHref(action, links);
            if (!href) return null;
            const primary = action.type === 'route';
            const link = el('a', primary
                ? 'inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-secondary px-3.5 text-sm font-semibold text-primary transition hover:bg-secondary-hover'
                : 'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-white px-3.5 text-sm font-semibold text-primary transition hover:border-secondary', null, [
                icon(ICONS[action.type] ?? ICONS.page),
                el('span', '', action.label),
            ]);
            link.href = href;
            return link;
        }).filter(Boolean);
        return buttons.length ? el('div', 'flex flex-wrap gap-2', null, buttons) : null;
    };

    // ---------- Thread
    const waypoint = (children, extra = '') => el('li', `assistant-waypoint relative pl-7 ${extra}`, null, children);

    const addUser = (text) => {
        thread.append(el('li', 'flex justify-end', null, [
            el('p', 'max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm whitespace-pre-line text-white [overflow-wrap:anywhere]', text),
        ]));
    };

    const addReply = (data) => {
        const cards = (data.cards ?? []).map(card).filter(Boolean);
        thread.append(waypoint([
            el('div', 'space-y-2.5', null, [
                el('p', 'text-sm leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]', data.reply),
                ...cards,
                actionButtons(data.actions ?? []),
            ]),
        ]));
    };

    const addTyping = () => {
        const dots = el('span', 'inline-flex items-center gap-1 rounded-2xl bg-white px-3 py-2.5 ring-1 ring-border', null, [0, 1, 2].map((i) => {
            const dot = el('span', 'assistant-dot size-1.5 rounded-full bg-secondary');
            dot.style.animationDelay = `${i * 160}ms`;
            return dot;
        }));
        const item = waypoint([dots, el('span', 'sr-only', 'TCC NAV is typing')]);
        item.dataset.typing = '';
        thread.append(item);
        return item;
    };

    const addError = (message, retry) => {
        const row = el('div', 'flex flex-wrap items-center gap-2', null, [el('p', 'text-sm text-alarm', message)]);
        if (retry) {
            const again = el('button', 'min-h-9 rounded-lg border border-border bg-white px-3 text-xs font-semibold text-primary transition hover:border-secondary', 'Try again');
            again.type = 'button';
            again.addEventListener('click', () => {
                item.remove();
                ask(retry, { resend: true });
            });
            row.append(again);
        }
        const item = waypoint([row], 'assistant-waypoint-error');
        thread.append(item);
    };

    const showIntro = (suggestions) => {
        intro.hidden = thread.children.length > 0;
        chips.replaceChildren(...suggestions.map((text) => {
            const chip = el('button', 'flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border bg-white px-4 py-2 text-left text-sm font-medium text-primary transition hover:border-secondary hover:bg-secondary/10', null, [
                el('span', '', text),
                icon(ICONS.page, 'size-4 shrink-0 text-text-muted'),
            ]);
            chip.type = 'button';
            chip.addEventListener('click', () => ask(text));
            return chip;
        }));
    };

    const pinAlert = (alert) => {
        const active = alert && alert.status === 'active';
        alertSlot.hidden = !active;
        alertSlot.replaceChildren(...(active ? [alertCard(alert, { pinned: true })] : []));
    };

    // ---------- Asking
    const updateComposer = () => {
        send.disabled = busy || input.value.trim() === '';
        counter.textContent = counterText(input.value.length, maxLength);
        input.style.height = 'auto';
        input.style.height = `${Math.min(input.scrollHeight, 128)}px`;
    };

    async function ask(text, { resend = false } = {}) {
        const message = text.trim();
        if (!message || busy) return;
        busy = true;
        intro.hidden = true;
        if (!resend) addUser(message);
        input.value = '';
        updateComposer();
        const typing = addTyping();
        scrollToEnd();

        const result = await request(root.dataset.askUrl, { method: 'POST', body: { message } });
        typing.remove();
        busy = false;
        updateComposer();

        if (result.ok && result.body?.data) {
            addReply(result.body.data);
            pinAlert(result.body.data.alert);
        } else {
            const { message: why, retry } = failure(result.status, result.body);
            addError(why, retry ? message : null);
        }
        scrollToEnd();
        if (!phone.matches) input.focus();
    }

    const load = async () => {
        if (loaded) return;
        loaded = true;
        const result = await request(root.dataset.stateUrl);
        const data = result.body?.data;
        if (!data) {
            loaded = false;
            showIntro(['Where’s my next class?', 'Where is the Registrar?', 'Is there an alert?', 'Report a problem']);
            return;
        }
        maxLength = data.max_length ?? maxLength;
        input.maxLength = maxLength;
        (data.history ?? []).forEach((turn) => (turn.role === 'user' ? addUser(turn.content) : addReply({ reply: turn.content })));
        showIntro(data.suggestions ?? []);
        pinAlert(data.alert ?? window.cnasAlert ?? null);
        scrollToEnd();
    };

    // ---------- Open and close
    const show = () => {
        document.documentElement.toggleAttribute('data-assistant-beside', beside.matches);
        panel.setAttribute('closedby', beside.matches ? 'none' : 'any'); // a click outside closes only the drawer
        if (beside.matches) panel.show();
        else panel.showModal();
        launcher.setAttribute('aria-expanded', 'true');
    };
    const open = () => {
        if (panel.open) return;
        show();
        load();
        requestAnimationFrame(() => {
            scrollToEnd();
            input.focus();
        });
    };
    const close = () => {
        if (!panel.open) return;
        panel.close();
    };
    panel.addEventListener('close', () => {
        if (panel.open) return; // closed only to change from drawer to beside the page, or back
        document.documentElement.removeAttribute('data-assistant-beside');
        launcher.setAttribute('aria-expanded', 'false');
        launcher.focus();
    });
    beside.addEventListener('change', () => {
        if (!panel.open) return;
        panel.close();
        show();
    });

    launcher.addEventListener('click', () => (panel.open ? close() : open()));
    // Safari has no closedby: close the drawer on a press that starts and ends outside it.
    if (!('closedBy' in HTMLDialogElement.prototype)) {
        const outside = (event) => !beside.matches && event.clientX < panel.getBoundingClientRect().left;
        let pressedOutside = false;
        panel.addEventListener('pointerdown', (event) => {
            pressedOutside = outside(event);
        });
        panel.addEventListener('pointerup', (event) => {
            if (pressedOutside && outside(event)) close();
        });
    }
    root.querySelector('[data-assistant-close]').addEventListener('click', close);
    // A non-modal dialog doesn't close on Esc by itself.
    panel.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
            event.preventDefault();
            close();
        }
    });

    clear.addEventListener('click', async () => {
        clear.disabled = true;
        const result = await request(root.dataset.clearUrl, { method: 'DELETE' });
        clear.disabled = false;
        if (!result.ok) return;
        thread.replaceChildren();
        intro.hidden = false;
        input.focus();
    });

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        ask(input.value);
    });
    input.addEventListener('input', updateComposer);
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            ask(input.value);
        }
    });

    // The alert poll (alerts/index.js) keeps the pinned card current while the panel is open.
    window.addEventListener('cnas:alert', (event) => pinAlert(event.detail));
    updateComposer();
}
