import { setUpPrivacyNotice } from './privacy-notice.js';
import { initSidebar } from './sidebar.js';
import { wireForms } from './forms.js';

// Show/hide toggle for password inputs (login and register pages).
document.querySelectorAll('[data-password-toggle]').forEach((button) => {
    const input = document.getElementById(button.getAttribute('aria-controls'));
    button.addEventListener('click', () => {
        const showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
        button.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
        button.querySelector('[data-icon-show]').classList.toggle('hidden', !showing);
        button.querySelector('[data-icon-hide]').classList.toggle('hidden', showing);
    });
});

// Clear server errors as soon as the user edits a field. Each error lists the fields it belongs to in
// data-error-for (e.g. "login password" for "Invalid credentials."); typing in any of them removes the
// message and the invalid state from all of them.
document.querySelectorAll('form[data-clear-errors]').forEach((form) => {
    form.addEventListener('input', (event) => {
        const name = event.target.name;
        if (!name) {
            return;
        }
        form.querySelectorAll('[data-error-for]').forEach((error) => {
            const fields = error.dataset.errorFor.split(/\s+/);
            if (!fields.includes(name)) {
                return;
            }
            fields.forEach((field) => {
                const input = form.elements.namedItem(field);
                if (input instanceof HTMLElement && input.getAttribute('aria-describedby') === error.id) {
                    input.removeAttribute('aria-invalid');
                    input.removeAttribute('aria-describedby');
                }
            });
            error.remove();
        });
    });
});

// Forms that ask first (data-confirm) and forms that are sent once (data-submit-once).
wireForms(document);

// Registration "Edit name": while closed, the name fields are disabled so they aren't sent
// and the server keeps the name split it read from the COR. Without JS they're always sent,
// pre-filled with that same split.
document.querySelectorAll('details[data-name-editor]').forEach((details) => {
    const fieldset = details.querySelector('fieldset');
    const sync = () => {
        fieldset.disabled = !details.open;
    };
    details.addEventListener('toggle', sync);
    sync();
});

// Sidebar (admin console and portal): small or wide beside the page, a drawer on phones and tablets.
const sidebar = document.querySelector('[data-sidebar]');
if (sidebar) initSidebar(sidebar);

// Top bar menus: the notification bell and the account menu (both <details>, so they open without JS). Close one on
// Escape, on a click outside it (which also means opening the other closes it), and after following one of its links.
document.querySelectorAll('[data-account-menu], [data-notification-menu]').forEach((menu) => {
    const close = () => {
        menu.open = false;
    };
    document.addEventListener('click', (event) => {
        if (menu.open && !menu.contains(event.target)) close();
    });
    menu.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && menu.open) {
            close();
            menu.querySelector('summary').focus();
        }
    });
    menu.querySelectorAll('[data-account-menu-link], [data-menu-link]').forEach((link) => link.addEventListener('click', close));
});

// Class form (My schedule / My classes): the chosen day beside it, the length buttons and finding a room.
const classForm = document.querySelector('[data-class-form]');
if (classForm) {
    import('./class-form.js').then(({ initClassForm }) => initClassForm(classForm));
}
// Import from COR (My schedule): the chosen file on the sheet, and the light over it while the server reads it.
const corImport = document.querySelector('[data-cor-import]:has(form)');
if (corImport) {
    import('./cor-import.js').then(({ initCorImport }) => initCorImport(corImport));
}

// Admin > Concerns and Accounts: what is pressed in the list opens beside it, without a reload.
const desk = document.querySelector('[data-desk]');
if (desk) {
    import('./desk.js').then(({ initDesk }) => initDesk(desk));
}

// Admin > Accounts: the search as you type and the open account's tools; and the form that creates one.
const accountsSearch = document.querySelector('[data-accounts-search]');
const accountCreate = document.querySelector('[data-account-create]');
if (accountsSearch || accountCreate) {
    import('./accounts.js').then(({ initAccountCreate, initAccountsSearch, initOpenAccount }) => {
        if (accountCreate) initAccountCreate(accountCreate);
        if (!accountsSearch) return;
        initAccountsSearch(accountsSearch);
        initOpenAccount(desk);
        document.addEventListener('desk:shown', () => initOpenAccount(desk));
    });
}

// Admin > Accounts and Settings: when the server refused a form, the first field to put right has the focus.
[...document.querySelectorAll(':is([data-desk], [data-admin-settings], .folk-form) [aria-invalid="true"]')].find((field) => field.offsetParent)?.focus();

// Admin "End alert": picking "All clear" or "False alarm" swaps in its message, unless the admin already wrote one.
document.querySelectorAll('form[data-resolve-form]').forEach((form) => {
    const message = form.elements.namedItem('resolved_message');
    let shown = form.querySelector('input[name="resolution"]:checked')?.dataset.defaultMessage;
    form.addEventListener('change', (event) => {
        if (event.target.name !== 'resolution') return;
        if (message.value.trim() === shown?.trim()) message.value = event.target.dataset.defaultMessage;
        shown = event.target.dataset.defaultMessage;
    });
});

// "Send emergency alert": the campus to put the pin on, and the wording of each kind.
const alertPicker = document.querySelector('[data-alert-picker]');
if (alertPicker) {
    import('./alert-picker.js').then(({ initAlertPicker }) => initAlertPicker(alertPicker));
}

// Live "12/60" counters beside the admin name fields (partials/char-counter).
if (document.querySelector('[data-char-counter-for]')) {
    import('./char-counter.js').then(({ initCharCounters }) => initCharCounters());
}

// The alert wording (send form and Edit alert): counters and the phone preview.
document.querySelectorAll('form:has([data-alert-wording])').forEach((form) => {
    import('./alert-wording.js').then(({ initAlertWording }) => initAlertWording(form));
});

// Admin top bar search: suggestions while typing, "/" to jump to it (the form alone already opens the results page).
// Admin > Alerts: the "I'm safe" panel refreshes itself every 10 s.
const safetyLive = document.querySelector('[data-safety-live]');
if (safetyLive) {
    import('./alert-safety-live.js').then(({ initSafetyLive }) => initSafetyLive(safetyLive));
}

// Help requests on the map (Admin > Alerts during an emergency, and an alert's report). On Admin > Alerts the queue
// refreshes every 5 s.
const helpWorkspace = document.querySelector('[data-help-workspace]');
if (helpWorkspace) {
    const helpLive = helpWorkspace.querySelector('[data-help-live]');
    if (helpLive) {
        import('./alert-safety-live.js').then(({ initLivePanel }) => initLivePanel(helpLive, helpLive.dataset.helpLive, 5000));
    }
    import('./alerts/help-map.js').then(({ initHelpMap }) => initHelpMap(helpWorkspace));
}

// Sidebar badges kept up to date (the admin's open concerns), every 30 s while the page is open.
// Signed-in pages update on their own: the bell everywhere, and the live pages' regions (live-page.js, LiveUpdates).
const livePoll = document.querySelector('[data-live-poll]');
if (livePoll) {
    import('./live-page.js').then(({ initLivePage }) => initLivePage(livePoll));
}

const liveBadges = [...document.querySelectorAll('[data-live-badge]')];
if (liveBadges.length) {
    import('./admin-badges.js').then(({ initLiveBadges }) => initLiveBadges(liveBadges));
}

const adminSearch = document.querySelector('[data-admin-search]');
if (adminSearch) {
    import('./admin-search.js').then(({ initAdminSearch }) => initAdminSearch(adminSearch));
}

// Toast notifications flashed by the server (partials/toasts), e.g. "Email verified".
const toastRegion = document.querySelector('[data-toast-region]');
if (toastRegion?.querySelector('[data-toast]')) {
    import('./toasts.js').then(({ initToasts }) => initToasts(toastRegion));
}

// "Ask TCC NAV": the portal's chat panel and its top bar button (partials/assistant, only while it is turned on).
const assistant = document.querySelector('[data-assistant]');
if (assistant) {
    import('./assistant.js').then(({ initAssistant }) => initAssistant(assistant));
}

// "Verify your email" and Settings → email change: "Resend code" waits out the cooldown with a countdown.
const retryCountdowns = document.querySelectorAll('[data-retry-countdown]');
if (retryCountdowns.length) {
    import('./retry-countdown.js').then(({ initRetryCountdown }) => retryCountdowns.forEach(initRetryCountdown));
}

const emailChangeForm = document.querySelector('form[data-email-change]');
if (emailChangeForm) {
    import('./email-change.js').then(({ initEmailChange }) => initEmailChange(emailChangeForm));
}

const resendButtons = document.querySelectorAll('[data-resend-cooldown]');
if (resendButtons.length) {
    import('./resend-cooldown.js').then(({ initResendCooldown }) => resendButtons.forEach(initResendCooldown));
}

// Admin Settings: the tabs (no reload, unsaved-change warnings) and the live push subscriber count.
const settingsTabs = document.querySelector('[data-settings-tabs]');
if (settingsTabs) {
    import('./settings-tabs.js').then(({ initSettingsTabs }) => initSettingsTabs(settingsTabs));
}
const adminSettings = document.querySelector('[data-admin-settings]');
if (adminSettings) {
    import('./admin-settings.js').then(({ initAdminSettings }) => initAdminSettings(adminSettings));
}
// Portal Settings: the motion (panels, the ID card, the alert drawings), the password rules and the spoken sample.
const settingsLive = document.querySelector('[data-settings-live]');
if (settingsLive) {
    import('./settings-live.js').then(({ initSettingsLive }) => initSettingsLive(settingsLive));
}
// Portal Help & contact: the note and the suggestion box, sending without a reload, and the copy buttons.
const help = document.querySelector('[data-help]');
if (help) {
    import('./help.js').then(({ initHelp }) => initHelp(help));
}
// A room's or building's QR code page (the "QR code" button on Admin > Rooms and Buildings): Print, Download PNG, doors.
const qrSheet = document.querySelector('[data-qr-sheet]');
if (qrSheet) {
    import('./qr-print.js').then(({ initQrPrint }) => initQrPrint(qrSheet));
}

// Portal Settings → Navigation: "Voice directions" for this browser (/navigate wires its own copy in navigation/main.js).
const voiceDirections = document.querySelector('[data-voice-directions]');
if (voiceDirections) {
    import('./voice-directions.js').then(({ initVoiceDirections }) => initVoiceDirections(voiceDirections));
}
// Portal Settings → Navigation: "Street view photos", saved on this browser for offline.
const photoOffline = document.querySelector('[data-photo-offline]');
if (photoOffline) {
    import('./photo-offline.js').then(({ initPhotoOffline }) => initPhotoOffline(photoOffline));
}

const pushSubscribersLive = document.querySelector('[data-push-subscribers-live]');
if (pushSubscribersLive) {
    import('./push-subscribers-live.js').then(({ initPushSubscribersLive }) => initPushSubscribersLive(pushSubscribersLive));
}

// Admin > 360° photos > Edit on the map: the photos as dots, the open photo and its north (big screens only).
const panoramaMapEditor = document.querySelector('[data-panorama-map-editor]');
if (panoramaMapEditor) {
    import('./panorama-map-editor.js').then(({ initPanoramaMapEditor }) => initPanoramaMapEditor(panoramaMapEditor));
}

// Admin lists (the assistant usage table): search as you type and a few rows per page, all in the page (table-search.js).
const searchableLists = document.querySelectorAll('[data-table-search-root]');
if (searchableLists.length) {
    import('./table-search.js').then(({ initTableSearch }) => searchableLists.forEach(initTableSearch));
}

// Admin alert forms (send and edit): the line under the level cards says what students get for the selection.
const severityPickers = document.querySelectorAll('[data-severity-picker]');
if (severityPickers.length) {
    import('./severity-picker.js').then(({ initSeverityPicker }) => severityPickers.forEach(initSeverityPicker));
}

// Admin "360° photos" list: "Upload photo" opens the upload form in a dialog (too-big check, errors, Uploading…).
const panoramasUpload = document.querySelector('[data-upload-modal]');
if (panoramasUpload) {
    import('./panoramas-upload.js').then(({ initPanoramasUpload }) => initPanoramasUpload(panoramasUpload));
}

// Admin "360° photos" list: "Replace photo" under the open photo, and "Replace photos" (many at once, matched by file name).
const panoramasReplace = document.querySelector('[data-replace-modal]');
if (panoramasReplace) {
    import('./panoramas-replace.js').then(({ initPanoramasReplace }) => initPanoramasReplace(panoramasReplace));
}

// Admin "360° photos" list: the campus with a dot for every photo, and the photo that is pressed, to look around in.
const panoramasList = document.querySelector('[data-panoramas-list]');
if (panoramasList) {
    import('./panoramas-list.js').then(({ initPanoramasList }) => initPanoramasList(panoramasList));
}

// Admin > Overview: the two-week road with the walking student, and where people go on the campus map.
const signInRoad = document.querySelector('[data-sign-in-road]');
if (signInRoad) {
    import('./overview.js').then(({ initOverview }) => initOverview(signInRoad, document.querySelector('[data-people-go]')));
}

// Admin > Map data: the campus with the parts that are pressed lit up, and the file that is brought back.
const mapData = document.querySelector('[data-map-data]');
if (mapData) {
    import('./map-data-page.js').then(({ initMapDataPage }) => initMapDataPage(mapData));
}

// Admin > Buildings, Admin > Rooms and their edit pages: the campus with the names on it, beside the list or the form.
const buildings = document.querySelector('[data-buildings]');
if (buildings) {
    import('./buildings-page.js').then(({ initBuildingsPage }) => initBuildingsPage(buildings));
}

// Sign in and registration: the student walking on the campus map in the background.
const campusWalk = document.querySelector('[data-campus-walk]');
if (campusWalk) {
    import('./campus-walk/index.js').then(({ initCampusWalk }) => initCampusWalk(campusWalk));
}

// Registration: the data privacy notice opens in a pop-up.
const privacyNotice = document.querySelector('[data-privacy-notice]');
if (privacyNotice?.showModal) setUpPrivacyNotice(privacyNotice, document.querySelector('form:has([name="consent"])'));

// Portal Home: the day line with the walking student, and the tabs of "Where to?".
const dayLine = document.querySelector('[data-day-line]');
if (dayLine) {
    import('./day-line.js').then(({ initDayLine }) => initDayLine(dayLine));
}
// My schedule / My classes: the line at the time it is now and the class in progress.
const week = document.querySelector('[data-week]');
if (week) {
    import('./week.js').then(({ initWeek }) => initWeek(week));
}
const placeTabs = document.querySelector('[data-place-tabs]');
if (placeTabs) {
    import('./place-tabs.js').then(({ initPlaceTabs }) => initPlaceTabs(placeTabs));
}
// Saved places and the staff's Home: the places on a small map of the campus.
const places = document.querySelector('[data-places]');
if (places) {
    import('./places-map.js').then(({ initPlacesMap }) => initPlacesMap(places));
}
// Admin > Emergency alerts: the phone beside the kinds of emergency shows what each one sends. Only where there is room
// for it and a mouse to point with (css/alerts-page.css hides it elsewhere).
const alertKinds = document.querySelector('[data-alert-kinds]');
if (alertKinds && matchMedia('(width >= 64rem) and (hover: hover)').matches) {
    import('./alert-kinds.js').then(({ initAlertKinds }) => initAlertKinds(alertKinds));
}
// Emergency alerts and an alert's report: where the alert is, and how long ago the active one was sent.
const alertSent = document.querySelector('[data-alert-sent]');
const alertMap = document.querySelector('[data-alert-map]');
if (alertSent || alertMap) {
    import('./alert-map.js').then(({ initAlertMap, initSentTime }) => {
        if (alertSent) initSentTime(alertSent);
        if (alertMap) initAlertMap(alertMap);
    });
}
