// The sidebar of the portal and the admin console (partials/app-sidebar, css/sidebar.css). The top bar's menu button makes
// it small or wide where it stands beside the page (kept for the next page in localStorage, read by
// partials/app-sidebar-head), and opens it as a drawer on phones and tablets: swipe it, tap beside it, press Escape or its
// close button to shut it.
export const SAVED_AS = 'sidebar';

/** What the menu button does next, for screen readers and as its tooltip. */
export function buttonLabel({ beside, small, open }) {
    if (beside) return small ? 'Show menu names' : 'Make the menu smaller';
    return open ? 'Close navigation' : 'Open navigation';
}

export function initSidebar(sidebar) {
    const root = document.documentElement;
    const button = document.querySelector('[data-sidebar-menu]');
    const page = document.querySelector('[data-sidebar-page]');
    const scroller = sidebar.querySelector('[data-sidebar-scroll]');
    const sheet = sidebar.querySelector('[data-sidebar-sheet]');
    const beside = matchMedia('(width >= 64rem)');
    const isOpen = () => sidebar.hasAttribute('data-open');
    const isSmall = () => root.hasAttribute('data-sidebar-small');

    const sync = () => {
        const label = buttonLabel({ beside: beside.matches, small: isSmall(), open: isOpen() });
        button.setAttribute('aria-label', label);
        button.title = beside.matches ? label : '';
        button.setAttribute('aria-expanded', String(beside.matches ? !isSmall() : isOpen()));
        // Browsers that can't place the names beside the icons (css/sidebar.css) show them as plain tooltips.
        if (!CSS.supports('anchor-scope: --stop')) {
            sidebar.querySelectorAll('.sidebar-link').forEach((link) => {
                link.title = beside.matches && isSmall() ? link.querySelector('.sidebar-label').textContent : '';
            });
        }
    };

    const setOpen = (open) => {
        sidebar.toggleAttribute('data-open', open);
        page.inert = open;
        for (const [name, value] of [['role', 'dialog'], ['aria-modal', 'true'], ['aria-label', 'Navigation']]) {
            if (open) sidebar.setAttribute(name, value);
            else sidebar.removeAttribute(name);
        }
        sync();
    };
    const openDrawer = () => {
        setOpen(true);
        scroller.scrollTo({ left: scroller.scrollWidth, behavior: 'instant' });
        // Two frames, so the jump is done before the slide starts.
        requestAnimationFrame(() => requestAnimationFrame(() => {
            scroller.scrollTo({ left: 0 });
            sidebar.querySelector('[data-sidebar-close]').focus({ preventScroll: true });
            // However the sheet leaves the screen (a swipe, a tap, Escape), the drawer is shut once it is out.
            seen.observe(sheet);
        }));
    };
    const closeDrawer = () => scroller.scrollTo({ left: scroller.scrollWidth });

    let shown = false;
    const seen = new IntersectionObserver((entries) => {
        const visible = entries.at(-1).intersectionRatio > 0.01;
        if (shown && !visible) {
            seen.disconnect();
            setOpen(false);
            button.focus();
        }
        shown = visible;
    }, { root: sidebar, threshold: [0, 0.01, 1] });

    button.addEventListener('click', () => {
        if (!beside.matches) return openDrawer();
        const small = root.toggleAttribute('data-sidebar-small');
        try {
            localStorage.setItem(SAVED_AS, small ? 'small' : 'wide');
        } catch {
            // Storage is off: it stays this way until the next page.
        }
        sync();
    });
    sidebar.addEventListener('click', (event) => {
        if (isOpen() && (!sheet.contains(event.target) || event.target.closest('[data-sidebar-close]'))) closeDrawer();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && isOpen()) closeDrawer();
    });
    if (!CSS.supports('animation-timeline: scroll()')) {
        scroller.addEventListener('scroll', () => sidebar.style.setProperty('--sidebar-dim', 1 - scroller.scrollLeft / sheet.offsetWidth));
    }
    // The window became wide enough for the sidebar to stand beside the page (or the other way round).
    beside.addEventListener('change', () => {
        seen.disconnect();
        shown = false;
        setOpen(false);
    });
    // Back to a page left through the open drawer.
    addEventListener('pageshow', (event) => {
        if (event.persisted && isOpen()) setOpen(false);
    });

    // In a low window the current page can be below the edge of the list.
    const nav = sidebar.querySelector('.sidebar-nav');
    const below = (nav.querySelector('[aria-current]')?.getBoundingClientRect().bottom ?? 0) + 20 - nav.getBoundingClientRect().bottom;
    if (below > 0) nav.scrollTop += below;
    sync();
}
