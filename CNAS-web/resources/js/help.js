// Portal Help & contact (portal/help-page, css/help.css): the message appears on the note over the suggestion box, is sent
// without a reload (the same POST /concerns, answered in JSON) and drops into the slot. "Your messages" then updates
// through live-page.js. Without this script the form posts as usual.

/** Say how many characters are left from here on. */
export const LEFT_FROM = 200;
const NOTE_LENGTH = 160; // more than the note can show
const SENT_FOR = 2600; // ms the box says "Sent" before a new note comes

/** What the server would refuse, so it isn't asked (each try counts for the limit): { topic: rule, message: rule }. */
export function problemsOf({ topic, message }, { min, max }) {
    const length = [...message.trim()].length;
    const problems = {};
    if (!topic) problems.topic = 'topic.required';
    if (length === 0) problems.message = 'message.required';
    else if (length < min) problems.message = 'message.min';
    else if (length > max) problems.message = 'message.max';
    return problems;
}

/** The start of the message as the note shows it. */
export function noteWords(message) {
    const words = message.trim().replace(/\s+/g, ' ');
    const letters = [...words];
    return letters.length > NOTE_LENGTH ? `${letters.slice(0, NOTE_LENGTH).join('')}…` : words;
}

/** "120 left" near the limit, nothing before. */
export function leftText(length, max) {
    return max - length <= LEFT_FROM ? `${max - length} left` : '';
}

/** What to say when it could not be sent and no field is to blame. */
export function whyNotSent(status) {
    if (status === 0) return 'Can’t reach TCC NAV. Check your internet and press Send again.';
    if (status === 429) return 'You sent a few messages already. Wait 10 minutes, then try again.';
    if (status === 401 || status === 419) return 'You were signed out. Copy your message, reload the page and sign in again.';
    return 'It could not be sent. Try again in a moment.';
}

function initForm(root) {
    const form = root.querySelector('[data-help-form]');
    const box = root.querySelector('[data-help-box]');
    const message = form.elements.namedItem('message');
    const button = form.querySelector('[type="submit"]');
    const [sent, failed, left] = ['sent', 'failed', 'left'].map((name) => form.querySelector(`[data-help-${name}]`));
    const note = box.querySelector('[data-help-note]');
    const [icon, topicName, words] = ['icon', 'topic', 'words'].map((name) => note.querySelector(`[data-note-${name}]`));
    const [plainIcon, plainName, plainExample] = [icon.getAttribute('d'), topicName.textContent, message.placeholder];
    const say = JSON.parse(form.dataset.words);
    const limits = { min: message.minLength, max: message.maxLength };
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let busy = false;
    let newNote = 0;

    const picked = () => form.querySelector('[name="topic"]:checked');
    const answers = () => ({ topic: picked()?.value, message: message.value });

    const showError = (field, text = '') => {
        const error = form.querySelector(`[data-help-error="${field}"]`);
        const control = field === 'message' ? message : form.querySelector('fieldset');
        error.textContent = text;
        error.hidden = !text;
        if (field === 'message') control.setAttribute('aria-invalid', String(Boolean(text)));
        if (text) control.setAttribute('aria-describedby', error.id);
        else control.removeAttribute('aria-describedby');
    };
    const showErrors = (errors) => {
        for (const field of ['topic', 'message']) showError(field, errors[field]);
        if (errors.topic) form.querySelector('[name="topic"]').focus();
        else if (errors.message) message.focus();
    };

    const draw = () => {
        const tile = picked()?.closest('label');
        icon.setAttribute('d', tile?.querySelector('path').getAttribute('d') ?? plainIcon);
        topicName.textContent = tile?.querySelector('[data-topic-label]').textContent ?? plainName;
        message.placeholder = picked()?.dataset.example ?? plainExample;
        words.textContent = noteWords(message.value);
        left.textContent = leftText(message.value.length, limits.max);
        if (busy) return;
        // The note leans down to the slot once it can be sent.
        box.dataset.state = Object.keys(problemsOf(answers(), limits)).length ? 'blank' : 'ready';
    };
    const freshNote = () => {
        clearTimeout(newNote);
        newNote = 0;
        busy = false;
        note.style.transition = 'none';
        draw();
        note.getBoundingClientRect();
        note.style.transition = '';
        if (!still.matches) note.animate([{ translate: '-50% -170%', rotate: '9deg' }, {}], { duration: 900, easing: 'cubic-bezier(0.2, 1.3, 0.4, 1)' });
    };

    form.addEventListener('input', (event) => {
        if (newNote) freshNote(); // already writing the next one
        sent.textContent = '';
        failed.textContent = '';
        showError(event.target.name);
        draw();
        // Each key moves the paper a little.
        if (event.target === message) note.style.setProperty('--lean', `${(Math.random() * 5 - 3).toFixed(1)}deg`);
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        // app.js (data-submit-once) has just turned the button off.
        const release = () => {
            button.disabled = false;
            // Turning it off dropped the keyboard focus.
            if (document.activeElement === document.body) button.focus({ preventScroll: true });
        };
        if (busy && !newNote) return;
        sent.textContent = '';
        failed.textContent = '';
        const problems = problemsOf(answers(), limits);
        if (Object.keys(problems).length) {
            release();
            showErrors(Object.fromEntries(Object.entries(problems).map(([field, rule]) => [field, say[rule]])));
            return;
        }

        busy = true;
        const body = new FormData(form);
        note.style.removeProperty('--lean');
        box.dataset.state = 'sending';
        box.scrollIntoView({ block: 'nearest', behavior: still.matches ? 'auto' : 'smooth' });
        const response = await fetch(form.action, { method: 'POST', body, headers: { Accept: 'application/json' }, credentials: 'same-origin' }).catch(() => null);
        const answer = await response?.json().catch(() => null);
        release();

        if (response?.status !== 201) {
            busy = false;
            box.dataset.state = 'failed';
            const errors = response?.status === 422 ? (answer?.errors ?? {}) : {};
            showErrors({ topic: errors.topic?.[0], message: errors.message?.[0] });
            // Only a visitor is asked for an email: the user signed out in another tab.
            if (!errors.topic && !errors.message) failed.textContent = whyNotSent(errors.email ? 401 : (response?.status ?? 0));
            return;
        }
        box.dataset.state = 'sent';
        sent.textContent = answer.message;
        showSentMessage(root, answer.data.id, still);
        form.querySelectorAll('[name="topic"]').forEach((radio) => {
            radio.checked = false;
        });
        message.value = '';
        message.placeholder = plainExample;
        left.textContent = '';
        newNote = setTimeout(freshNote, SENT_FOR);
    });

    draw();
}

/** Asks for the page's live parts now, and slides the message in once it is in the list. */
function showSentMessage(root, id, still) {
    const list = root.querySelector('#your-messages');
    const arrived = new MutationObserver(() => {
        const row = document.getElementById(`concern-${id}`);
        if (!row) return;
        arrived.disconnect();
        if (still.matches) return;
        row.animate([{ backgroundColor: 'rgb(197 155 39 / 0.25)' }, {}], { duration: 2500, easing: 'ease-out' });
        row.querySelector('.help-bubble').animate([{ translate: '0 -2.5rem', scale: 0.85, opacity: 0 }, {}], { duration: 550, easing: 'cubic-bezier(0.25, 1.4, 0.45, 1)' });
    });
    arrived.observe(list, { childList: true });
    document.dispatchEvent(new Event('live:refresh'));
}

function initCopy(button) {
    if (!navigator.clipboard) return;
    const tip = button.nextElementSibling;
    let timer = 0;
    button.hidden = false;
    button.addEventListener('click', async () => {
        const copied = await navigator.clipboard.writeText(document.getElementById(button.dataset.helpCopy).textContent.trim()).then(() => true, () => false);
        clearTimeout(timer);
        button.toggleAttribute('data-copied', copied);
        tip.textContent = copied ? 'Copied' : 'Copy failed';
        timer = setTimeout(() => {
            button.removeAttribute('data-copied');
            tip.textContent = '';
        }, 2000);
    });
}

export function initHelp(root) {
    initForm(root);
    root.querySelectorAll('[data-help-copy]').forEach(initCopy);
}
