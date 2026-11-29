// /app/photo-viewer: the 360° viewer the mobile app shows. The app calls window.cnasPhotoViewer.receive(message) from
// its WebView; on the web preview it shows the page in an iframe and posts the messages instead. Answers go back
// through window.ReactNativeWebView or to the parent window. The protocol is in photo-viewer-bridge.js: the photos come
// from /api/map, never from a message, so a page that opens or frames this one can only pick among the public photos.
import { loadMapData } from './map-data.js';
import { loadViewer } from './panorama-viewer.js';
import { createPhotoViewerBridge, viewerNodes } from './photo-viewer-bridge.js';

const framed = window.parent !== window;
const post = (message) => {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
    else if (framed) window.parent.postMessage(message, '*');
};

const root = document.querySelector('[data-photo-viewer]');
const bridge = createPhotoViewerBridge({
    container: root,
    load: loadViewer,
    post,
    nodes: () => loadMapData(root.dataset.mapUrl).then(viewerNodes),
});
window.cnasPhotoViewer = { receive: (message) => bridge.receive(message) };
// Only the frame this page is shown in may send messages (the web preview).
window.addEventListener('message', (event) => {
    if (framed && event.source === window.parent) bridge.receive(event.data);
});
post({ type: 'ready' });
