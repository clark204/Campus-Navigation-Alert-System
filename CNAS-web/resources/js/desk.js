// Admin > Concerns and Accounts (css/desk.css): a list and, beside it, what is pressed in it. Every link is a page of its
// own, so all of it works without this script. With it, the page is fetched and only the parts of the sheet that changed
// ([data-desk-part], matched by id) are put in place: the list keeps its scroll, and the address, the title and the Back
// button follow. When the server answers with something else (signed out, the account is gone) the link is simply
// followed; when it can't be reached, a toast says so and everything stays as it was.
import { showToast } from './toasts.js';
import { wireForms } from './forms.js';

const PARTS = '[data-desk-part][id]';
const TYPED = 'textarea, input:not([type="hidden"], [type="checkbox"], [type="radio"], [type="submit"])';

/** The address without what comes after #. */
export const pageOf = (url) => url.split('#')[0];

/** What was typed and not sent, as the forms name it (data-desk-typed="sent your reply"), or null. */
export function typedIn(forms) {
    const form = [...forms].find((each) => [...each.querySelectorAll(TYPED)].some((field) => field.value.trim() !== '' && field.value !== field.defaultValue));
    return form ? form.dataset.deskTyped : null;
}

export function initDesk(desk) {
    const main = desk.querySelector('[data-desk-main]');
    const said = document.querySelector('[data-toast-live]');
    const isNarrow = () => !main.offsetParent || !desk.querySelector('.desk-side').offsetParent;
    let shown = pageOf(location.href);
    let asking = null;

    // The row that is open is in view, and a conversation shows its last message.
    const settle = () => {
        const list = desk.querySelector('.desk-list');
        const row = list?.querySelector('[aria-current="true"]');
        if (row && list.scrollHeight > list.clientHeight) {
            const [box, view] = [row.getBoundingClientRect(), list.getBoundingClientRect()];
            if (box.top < view.top || box.bottom > view.bottom) list.scrollTop += box.top - view.top - view.height / 3;
        }
        const end = desk.querySelector('[data-desk-end]');
        if (end) end.scrollTop = end.scrollHeight;
    };

    const put = (fresh, { toListTop }) => {
        for (const part of desk.querySelectorAll(PARTS)) {
            const next = fresh.getElementById(part.id);
            if (!next || next.innerHTML === part.innerHTML) continue;
            // Our own server's page (every value escaped by Blade), fetched from this site by the person signed in.
            part.innerHTML = next.innerHTML;
            wireForms(part);
        }
        desk.toggleAttribute('data-open', fresh.querySelector('[data-desk]').hasAttribute('data-open'));
        document.title = fresh.title;
        const trail = document.querySelector('nav[aria-label="Breadcrumb"]');
        const nextTrail = fresh.querySelector('nav[aria-label="Breadcrumb"]');
        if (trail && nextTrail) trail.innerHTML = nextTrail.innerHTML;
        if (toListTop) desk.querySelector('.desk-list')?.scrollTo(0, 0);
        main.scrollTop = 0;
    };

    const open = async (url, { push = true, link = null } = {}) => {
        const typed = typedIn(desk.querySelectorAll('form[data-desk-typed]'));
        if (typed && !window.confirm(`You haven’t ${typed} yet. Leave it?`)) {
            if (!push) history.pushState(null, '', shown);
            return;
        }
        asking?.abort();
        const mine = (asking = new AbortController());
        const closing = link?.dataset.deskLink === 'close';
        const isRow = Boolean(link) && !link.dataset.deskLink && Boolean(link.closest('.desk-list')) && !link.closest('nav');
        const before = desk.querySelector('.desk-list [aria-current="true"]');
        if (isRow) {
            before?.removeAttribute('aria-current');
            link.setAttribute('aria-current', 'true');
        }
        desk.setAttribute('aria-busy', 'true');
        try {
            const response = await fetch(url, { headers: { Accept: 'text/html' }, signal: mine.signal });
            const fresh = new DOMParser().parseFromString(await response.text(), 'text/html');
            if (mine.signal.aborted) return;
            if (!response.ok || response.redirected || !fresh.querySelector('[data-desk]')) {
                location.assign(url);
                return;
            }
            const wasNarrow = isNarrow();
            const lastRow = before?.getAttribute('href');
            put(fresh, { toListTop: link?.dataset.deskLink === 'list' || Boolean(link?.closest('nav')) });
            if (push) history.pushState(null, '', url);
            shown = pageOf(location.href);
            settle();
            document.dispatchEvent(new CustomEvent('desk:shown'));

            const again = (href) => href && [...desk.querySelectorAll('a')].find((each) => each.offsetParent && each.getAttribute('href') === href);
            if (closing) {
                (again(lastRow) ?? desk.querySelector('.desk-list a'))?.focus({ preventScroll: false });
            } else if (wasNarrow || !again(link?.getAttribute('href'))) {
                if (link) main.focus({ preventScroll: true });
            } else {
                again(link.getAttribute('href')).focus({ preventScroll: true });
            }
            if (desk.getBoundingClientRect().top < 64 && isNarrow() && !closing) desk.scrollIntoView({ block: 'start' });
            const name = desk.hasAttribute('data-open') && main.querySelector('h2')?.textContent;
            if (name && said) said.textContent = `Opened: ${name.trim()}`;
        } catch (error) {
            if (error.name === 'AbortError') return;
            if (isRow) {
                link.removeAttribute('aria-current');
                before?.setAttribute('aria-current', 'true');
            }
            if (!push) history.pushState(null, '', shown);
            showToast({ title: 'Can’t reach the server', body: 'Check the connection, then press it again.' });
        } finally {
            if (asking === mine) {
                asking = null;
                desk.removeAttribute('aria-busy');
            }
        }
    };

    desk.addEventListener('click', (event) => {
        const link = event.target.closest('a[data-desk-link], .desk-pages a');
        if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (pageOf(link.href) === pageOf(location.href)) {
            if (isNarrow()) main.focus();
            return;
        }
        open(link.href, { link });
    });
    window.addEventListener('popstate', () => {
        if (pageOf(location.href) !== shown) open(location.href, { push: false });
    });
    // The search of the accounts writes its own address (accounts.js).
    document.addEventListener('desk:address', () => (shown = pageOf(location.href)));

    settle();
}
