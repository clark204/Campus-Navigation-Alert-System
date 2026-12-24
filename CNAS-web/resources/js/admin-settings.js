// Admin Settings (admin/settings-page, css/admin-settings.css), on top of the tabs (settings-tabs.js): on a phone a setting
// takes the place of the list; Save wakes up with the first change and Undo puts back what was there; what people will see
// follows what is typed; and an emergency contact is moved, shown or hidden without a reload. Without it every link and
// form still works, with a reload.
import { initPasswordRules } from './password-rules.js';
import { isFieldDirty } from './settings-tabs.js';
import { showToast } from './toasts.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Whether anything in the form differs from what the page loaded with. */
export const isEdited = (form) => [...form.elements].some((field) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(field.tagName) && field.type !== 'hidden' && isFieldDirty(field));

/** The line under "Get the TCC NAV app". */
export const versionLine = (version) => (version.trim() ? `For Android, version ${version.trim()}` : 'For Android');

function initPhone(sets) {
    const main = sets.querySelector('[data-settings-main]');
    const list = sets.querySelector('[data-settings-tabs]');
    const isNarrow = () => !main.offsetParent || !list.offsetParent;
    const openTab = () => list.querySelector('[aria-selected="true"]');
    let cameFromList = false;

    // Before settings-tabs.js writes the setting into the address: on a phone, Back then leads to the list.
    list.addEventListener('click', (event) => {
        const tab = event.target.closest('[role="tab"]');
        if (!tab || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
        const narrow = isNarrow();
        if (narrow) {
            history.pushState(null, '', location.href);
            cameFromList = true;
        }
        sets.setAttribute('data-open', '');
        if (!narrow) return;
        main.focus({ preventScroll: true });
        sets.scrollIntoView({ block: 'start' });
    }, true);
    for (const panel of sets.querySelectorAll('[role="tabpanel"]')) panel.addEventListener('settings:tab-shown', () => (main.scrollTop = 0));

    const close = () => {
        cameFromList = false;
        sets.removeAttribute('data-open');
        if (isNarrow()) openTab().focus();
    };
    window.addEventListener('popstate', () => {
        if (!new URLSearchParams(location.search).has('tab')) close();
    });
    sets.querySelector('[data-settings-close]').addEventListener('click', (event) => {
        event.preventDefault();
        if (cameFromList) {
            history.back();
            return;
        }
        history.replaceState(null, '', sets.dataset.listUrl);
        close();
    });
}

function initForm(form) {
    const save = form.querySelector('.save [type="submit"]');
    const undo = form.querySelector('[data-undo]');
    // The server refused it: the page holds what was typed, not what is saved, so it can be sent again as it is.
    const refused = form.querySelector('[aria-invalid="true"]') !== null;
    const show = () => {
        const edited = isEdited(form);
        save.disabled = !edited && !refused;
        undo.hidden = !edited;
    };
    form.addEventListener('input', show);
    form.addEventListener('reset', () => setTimeout(() => {
        show();
        // The previews and the list follow too.
        for (const field of form.elements) if (field.type !== 'hidden') field.dispatchEvent(new Event('input', { bubbles: true }));
        form.querySelector('input:not([type="hidden"])').focus();
    }));
    window.addEventListener('pageshow', show);
    show();
}

function initPreviews(sets) {
    const follow = (field, line, words) => {
        const show = () => (line.textContent = words(field.value));
        field.addEventListener('input', show);
        show();
    };
    for (const name of ['email', 'phone', 'address']) {
        follow(sets.querySelector(`[data-shows="${name}"]`), sets.querySelector(`[data-line="${name}"] span`), (value) => value.trim() || 'Empty');
    }
    follow(sets.querySelector('#mobile-app-version'), sets.querySelector('[data-app-version]'), versionLine);
}

/** Lets rows that changed places glide there. `change` puts them in their new places. */
function glide(lists, change) {
    const tops = new Map();
    for (const list of lists) for (const row of list.children) tops.set(row, row.getBoundingClientRect().top);
    change();
    if (calm.matches) return;
    for (const [row, top] of tops) {
        const by = row.isConnected ? top - row.getBoundingClientRect().top : 0;
        if (by) row.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
}

function initContacts(section, state) {
    const said = document.querySelector('[data-toast-live]');
    let sending = false;

    // The rows stay the same elements, in the order and with the words of the answer. An edit form that is open is kept.
    const put = (fresh) => {
        const [calls, dials] = ['[data-calls]', '[data-dials]'].map((name) => section.querySelector(name));
        const answer = fresh.getElementById(section.id);
        glide([calls, dials], () => {
            for (const next of answer.querySelectorAll('[data-calls] > li')) {
                const row = calls.querySelector(`[data-call="${next.dataset.call}"]`);
                if (!row) continue;
                // Our own server's page (every value escaped by Blade), asked for by the person signed in.
                row.querySelector('.call').replaceWith(next.querySelector('.call'));
                row.querySelector('[data-call-shown]').value = next.querySelector('[data-call-shown]').value;
                calls.append(row);
            }
            const old = new Map([...dials.children].map((row) => [row.dataset.call, row]));
            dials.replaceChildren(...[...answer.querySelector('[data-dials]').children].map((next) => old.get(next.dataset.call) ?? next));
        });
        state.textContent = fresh.querySelector('#tab-emergency-contacts [data-tab-state]').textContent;
    };

    section.addEventListener('submit', async (event) => {
        const form = event.target;
        if (!form.hasAttribute('data-in-place')) return;
        event.preventDefault();
        if (sending) return;
        sending = true;
        const id = form.closest('[data-call]').dataset.call;
        const { again } = form.querySelector('[data-again]').dataset;
        try {
            const response = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'text/html' } });
            const fresh = new DOMParser().parseFromString(await response.text(), 'text/html');
            if (!response.ok || !fresh.querySelector('[data-calls]')) {
                location.reload(); // Signed out, or the contact is gone: the page says so.
                return;
            }
            put(fresh);
            const row = section.querySelector(`[data-calls] [data-call="${id}"]`);
            const button = row.querySelector(`[data-again="${again}"]`);
            (button.disabled ? row.querySelector('.call-move button:not(:disabled)') : button)?.focus({ preventScroll: true });
            row.scrollIntoView({ block: 'nearest' });
            const wrong = fresh.querySelector(`#${section.id} [role="alert"]`);
            if (wrong) showToast({ title: 'Not changed', body: wrong.textContent.trim() });
            else if (said) said.textContent = fresh.querySelector('[data-toast] [data-toast-message]')?.textContent.trim() ?? '';
        } catch {
            showToast({ title: 'Can’t reach the server', body: 'Nothing changed. Check the connection, then press it again.' });
        } finally {
            sending = false;
        }
    });

    // Cancel puts back what was there and closes the form.
    section.addEventListener('reset', (event) => {
        const box = event.target.closest('details');
        box.open = false;
        box.querySelector('summary').focus();
        setTimeout(() => event.target.dispatchEvent(new Event('change', { bubbles: true })));
    });
    section.addEventListener('toggle', ({ target }) => {
        if (target.open) target.querySelector('input:not([type="hidden"])')?.focus();
    }, true);
}

export function initAdminSettings(sets) {
    initPhone(sets);
    sets.querySelectorAll('[data-settings-form]').forEach(initForm);
    initPreviews(sets);
    initContacts(sets.querySelector('#emergency-contacts'), sets.querySelector('#tab-emergency-contacts [data-tab-state]'));
    initPasswordRules(sets.querySelector('[data-password-form]'));
}
