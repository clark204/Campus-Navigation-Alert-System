// "Where to?" on the portal Home (portal/places): the tabs, with the arrow keys, Home and End. A tab also opens when the
// browser's "Find in page" finds something in it. Tells the map beside it, if any (places-map.js), which list is open.
import { nextTabIndex } from './settings-tabs.js';

export function initPlaceTabs(tablist) {
    const tabs = [...tablist.querySelectorAll('[role="tab"]')];
    const panelOf = (tab) => document.getElementById(tab.getAttribute('aria-controls'));

    const select = (tab) => {
        for (const other of tabs) {
            const selected = other === tab;
            other.setAttribute('aria-selected', String(selected));
            other.tabIndex = selected ? 0 : -1;
            if (selected) panelOf(other).removeAttribute('hidden');
            else panelOf(other).setAttribute('hidden', 'until-found');
        }
        tablist.dispatchEvent(new CustomEvent('place-tab', { bubbles: true, detail: panelOf(tab) }));
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };

    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => select(tab));
        tab.addEventListener('keydown', (event) => {
            const next = nextTabIndex(event.key, index, tabs.length);
            if (next === null) return;
            event.preventDefault();
            select(tabs[next]);
            tabs[next].focus();
        });
        panelOf(tab).addEventListener('beforematch', () => select(tab));
    });
}
