// The camera behind /navigate's "Scan QR" (page only, not shared with the app). The browser's own BarcodeDetector
// reads the code where it can (Chrome on Android); elsewhere (iPhone Safari) jsQR reads frames drawn on a canvas,
// and is only downloaded the first time someone scans. The back camera is used, and it is always switched off on stop.
import { readPlaceCode } from './qr.js';

const SCAN_EVERY_MS = 200;
// jsQR reads a frame scaled down to this width: quicker, and plenty for a code held near the camera.
const JSQR_WIDTH = 640;

/** Why the camera can't be used, in words for the person, or '' when it can be tried. */
export function cameraProblem() {
    if (!window.isSecureContext) return "This page isn't on a secure (https) connection, so the camera can't be used.";
    if (!navigator.mediaDevices?.getUserMedia) return "This browser can't use the camera.";
    return '';
}

async function nativeReader() {
    if (!('BarcodeDetector' in window)) return null;
    try {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        if (!formats.includes('qr_code')) return null;
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
    } catch {
        return null;
    }
}

async function jsqrReader() {
    const { default: jsQR } = await import('jsqr');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    return async (video) => {
        const scale = Math.min(1, JSQR_WIDTH / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
        return jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? null;
    };
}

const DEFAULT_STATUS = 'Point your camera at the code. It reads by itself.';
const NOT_OURS = "That isn't a TCC NAV door code. Scan the QR code on a room's door.";
const BLOCKED = "Camera access is blocked for this site. Allow the camera in your browser's settings, or choose your starting point from the list.";
const NO_CAMERA = "No camera could be opened. Choose your starting point from the list instead.";
// How long the "found" state shows before the dialog closes.
const FOUND_MS = 700;

/**
 * Wires /navigate's [data-qr-scan-open] button and [data-qr-scan] dialog. `isPlace(id)` checks a place id; `apply`
 * gets { from, to } from a CNAS code and returns the place it starts from (for "Starting from …").
 * The camera runs only while the dialog is open, and stops on Cancel, Esc, or when the page is hidden.
 */
export function initQrScan({ isPlace, apply }) {
    const openButton = document.querySelector('[data-qr-scan-open]');
    const dialog = document.querySelector('dialog[data-qr-scan]');
    if (!openButton || !dialog || typeof dialog.showModal !== 'function') {
        if (openButton) openButton.hidden = true;
        return;
    }
    const video = dialog.querySelector('[data-qr-video]');
    const status = dialog.querySelector('[data-qr-status]');
    const errorBox = dialog.querySelector('[data-qr-error]');
    let scanner = null;
    let lastText = '';
    let foundTimer = 0;
    let session = 0;

    const showError = (message) => {
        errorBox.textContent = message;
        errorBox.hidden = !message;
    };

    const close = () => {
        session++;
        clearTimeout(foundTimer);
        scanner?.stop();
        scanner = null;
        if (dialog.open) dialog.close();
    };

    const onCode = (text) => {
        if (text === lastText || dialog.hasAttribute('data-found')) return;
        lastText = text;
        const found = readPlaceCode(text, isPlace);
        if (!found) {
            showError(NOT_OURS);
            return;
        }
        const place = apply(found);
        showError('');
        dialog.setAttribute('data-found', '');
        status.textContent = place ? `Starting from ${place.name}` : 'Found';
        navigator.vibrate?.(60);
        scanner?.stop();
        foundTimer = setTimeout(close, FOUND_MS);
    };

    const open = async () => {
        const mine = ++session;
        lastText = '';
        dialog.removeAttribute('data-found');
        status.textContent = DEFAULT_STATUS;
        showError(cameraProblem());
        dialog.showModal();
        dialog.querySelector('[data-qr-scan-close]').focus();
        if (cameraProblem()) return;
        try {
            const started = await startScanner(video, onCode);
            if (mine !== session) started.stop(); // closed while the camera was starting
            else scanner = started;
        } catch (error) {
            if (mine === session) showError(error?.name === 'NotAllowedError' ? BLOCKED : NO_CAMERA);
        }
    };

    // A long press on the small QR button shows what it does (hover and keyboard focus show it through CSS), without
    // opening the camera; a normal tap opens it.
    let pressTimer = 0;
    let hinted = false;
    const hideHint = () => openButton.removeAttribute('data-hint');
    openButton.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse') return;
        hinted = false;
        clearTimeout(pressTimer);
        pressTimer = setTimeout(() => {
            hinted = true;
            openButton.setAttribute('data-hint', '');
            setTimeout(hideHint, 1800);
        }, 500);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => openButton.addEventListener(type, () => clearTimeout(pressTimer)));
    openButton.addEventListener('contextmenu', (event) => event.preventDefault());
    openButton.addEventListener('click', () => {
        if (hinted) {
            hinted = false;
            return;
        }
        hideHint();
        open();
    });
    dialog.querySelector('[data-qr-scan-close]').addEventListener('click', close);
    dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        close();
    });
    // The dialog's close (Cancel, Esc, a found code) returns focus to the button, or to the destination when a
    // code filled in the start and the destination is still empty.
    dialog.addEventListener('close', () => {
        const destination = document.querySelector('[data-destination]');
        (dialog.hasAttribute('data-found') && destination && !destination.value ? destination : openButton).focus();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && dialog.open) close();
    });
}

/**
 * Starts the back camera in `video` and calls onCode(text) for each QR code read, until stop().
 * Rejects when the camera can't be had: error.name 'NotAllowedError' (permission refused) or another DOMException.
 */
export async function startScanner(video, onCode) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    let stopped = false;
    let timer = 0;
    const stop = () => {
        stopped = true;
        clearTimeout(timer);
        stream.getTracks().forEach((track) => track.stop());
        video.srcObject = null;
    };
    try {
        video.srcObject = stream;
        await video.play();
        const read = (await nativeReader()) ?? (await jsqrReader());
        const tick = async () => {
            if (stopped) return;
            if (video.readyState >= 2 && video.videoWidth > 0) {
                try {
                    const text = await read(video);
                    if (text && !stopped) onCode(text);
                } catch {
                    // A frame that couldn't be read: try the next one.
                }
            }
            if (!stopped) timer = setTimeout(tick, SCAN_EVERY_MS);
        };
        tick();
    } catch (error) {
        stop();
        throw error;
    }
    return { stop };
}
