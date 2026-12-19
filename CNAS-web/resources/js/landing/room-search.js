// "Where are you going?": a small combobox over the rooms. createRoomSearch(root, { places, onPick }) → { set(place) }
import { placeDetail, searchPlaces } from './campus-data.js';

export function createRoomSearch(root, { places, onPick }) {
    const input = root.querySelector('input');
    const list = root.querySelector('[role=listbox]');
    let options = [];
    let active = -1;
    let chosen = null;
    const close = () => {
        list.hidden = true;
        active = -1;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    };
    const mark = (i) => {
        active = i;
        [...list.children].forEach((li, n) => li.setAttribute('aria-selected', n === i));
        list.children[i]?.scrollIntoView({ block: 'nearest' });
        input.setAttribute('aria-activedescendant', list.children[i]?.id ?? '');
    };
    const pick = (p) => {
        close();
        onPick(p);
    };
    const open = (query) => {
        options = searchPlaces(places, query);
        list.replaceChildren(...options.map((p, i) => {
            const li = document.createElement('li');
            li.id = `room-${p.id}`;
            li.setAttribute('role', 'option');
            const [name, detail] = [document.createElement('b'), document.createElement('span')];
            name.textContent = p.name;
            detail.textContent = placeDetail(p);
            li.append(name, detail);
            li.addEventListener('pointerdown', (e) => e.preventDefault());
            li.addEventListener('click', () => pick(options[i]));
            return li;
        }));
        if (!options.length) {
            const none = document.createElement('li');
            none.className = 'none';
            none.textContent = 'No room with that name. Try part of it, like “lab” or “201”.';
            list.append(none);
        }
        list.hidden = false;
        active = -1;
        input.setAttribute('aria-expanded', 'true');
    };
    input.addEventListener('focus', () => { input.select(); open(''); });
    input.addEventListener('input', () => open(input.value));
    input.addEventListener('blur', () => {
        close();
        // Text typed without choosing a room goes back to the room shown.
        if (chosen) input.value = chosen.name;
    });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') return close();
        if (e.key === 'Enter') {
            const p = options[Math.max(0, active)];
            if (p && !list.hidden) {
                e.preventDefault();
                pick(p);
            }
            return;
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        if (list.hidden) open('');
        if (options.length) mark((active + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    });
    return {
        set(p) {
            chosen = p;
            input.value = p.name;
        },
    };
}
