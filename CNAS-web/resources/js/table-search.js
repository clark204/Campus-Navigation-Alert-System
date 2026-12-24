// Admin lists (the assistant usage table): search as you type over every row already on the page, then show a few rows per
// page. Buildings and Rooms search with matchesQuery (buildings-page.js).
// Nothing is requested from the server: every row is in the page, and the rows are hidden or shown here.

// Does the text hold every word of the query? Case and extra spaces don't matter, and the order of words doesn't.
export function matchesQuery(text, query) {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const haystack = text.toLowerCase();

    return words.every((word) => haystack.includes(word));
}

// One page of items. Page numbers start at 1 and are kept within the pages there are (an empty list has one page).
export function paginate(items, page, size) {
    const pages = Math.max(1, Math.ceil(items.length / size));
    const current = Math.min(Math.max(1, page), pages);
    const start = (current - 1) * size;

    return { items: items.slice(start, start + size), page: current, pages, start };
}

// The page numbers to show: all of them up to 9 pages, else the first two, the last two and two each side of the
// current page, with '…' for the gaps. The same idea as Laravel's pages on the server-paged lists.
export function pageNumbers(current, last) {
    if (last <= 9) return Array.from({ length: last }, (_, index) => index + 1);
    const shown = new Set([1, 2, last - 1, last]);
    for (let page = current - 2; page <= current + 2; page++) if (page >= 1 && page <= last) shown.add(page);
    const sorted = [...shown].sort((a, b) => a - b);
    return sorted.flatMap((page, index) => (index > 0 && page - sorted[index - 1] > 1 ? ['…', page] : [page]));
}

// The same buttons as the server-paged lists (resources/views/pagination/pages.blade.php).
const BUTTON =
    'inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg border px-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const BUTTON_IDLE = 'border-border bg-surface text-primary hover:border-secondary hover:bg-secondary/10';
const BUTTON_CURRENT = 'border-primary bg-primary text-white';
const BUTTON_OFF = 'cursor-not-allowed border-border bg-surface text-text-muted/50';
const ARROW = { previous: 'm15 6-6 6 6 6', next: 'm9 6 6 6-6 6' };

const arrowIcon = (direction) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [name, value] of Object.entries({
        viewBox: '0 0 24 24',
        class: 'size-4 shrink-0',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
    })) {
        svg.setAttribute(name, value);
    }
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ARROW[direction]);
    svg.append(path);
    return svg;
};

export function initTableSearch(root) {
    const input = root.querySelector('[data-table-search]');
    const rows = [...root.querySelectorAll('[data-row]')];
    const size = Number(root.dataset.pageSize ?? 10);
    const pager = root.querySelector('[data-pager]');
    const summary = root.querySelector('[data-summary]');
    const noMatch = root.querySelector('[data-no-match]');
    let page = 1;

    const item = (child, className = '') => {
        const li = document.createElement('li');
        if (className) li.className = className;
        li.append(child);
        return li;
    };

    const button = (label, target, { current = false, disabled = false, text = label, arrow = null } = {}) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label', label);
        el.className = `${BUTTON} ${disabled ? BUTTON_OFF : current ? BUTTON_CURRENT : BUTTON_IDLE}`;
        el.disabled = disabled;
        if (current) el.setAttribute('aria-current', 'page');
        if (arrow) {
            // The word hides under 640 px, like the server-paged lists, so the bar fits a phone.
            const word = document.createElement('span');
            word.className = 'hidden sm:inline';
            word.textContent = text;
            el.append(...(arrow === 'previous' ? [arrowIcon(arrow), word] : [word, arrowIcon(arrow)]));
        } else {
            el.textContent = text;
        }
        el.addEventListener('click', () => {
            page = target;
            render();
        });

        return el;
    };

    const renderPager = (view) => {
        pager.hidden = view.pages <= 1;
        const where = document.createElement('span');
        where.className = 'px-1.5 text-sm text-text-muted tabular-nums';
        where.textContent = `Page ${view.page} of ${view.pages}`;
        const numbers = pageNumbers(view.page, view.pages).map((number) => {
            if (number === '…') {
                const gap = document.createElement('span');
                gap.className = 'px-1 text-sm text-text-muted';
                gap.setAttribute('aria-hidden', 'true');
                gap.textContent = '…';
                return item(gap, 'hidden sm:block');
            }
            return item(button(`Page ${number}`, number, { text: String(number), current: number === view.page }), 'hidden sm:block');
        });
        const list = document.createElement('ul');
        list.className = 'flex flex-wrap items-center gap-1.5';
        list.append(
            item(button('Previous page', view.page - 1, { text: 'Previous', disabled: view.page === 1, arrow: 'previous' })),
            item(where, 'sm:hidden'),
            ...numbers,
            item(button('Next page', view.page + 1, { text: 'Next', disabled: view.page === view.pages, arrow: 'next' })),
        );
        pager.replaceChildren(list);
    };

    const render = () => {
        const matches = rows.filter((row) => matchesQuery(row.dataset.search ?? '', input?.value ?? ''));
        const view = paginate(matches, page, size);
        page = view.page;

        const shown = new Set(view.items);
        rows.forEach((row) => {
            row.hidden = !shown.has(row);
        });

        if (noMatch) noMatch.hidden = matches.length > 0;
        if (summary) {
            summary.textContent = matches.length === 0
                ? '0 matches'
                : `Showing ${view.start + 1} to ${view.start + view.items.length} of ${matches.length}`;
        }
        if (pager) renderPager(view);
    };

    input?.addEventListener('input', () => {
        page = 1;
        render();
    });
    render();
}
