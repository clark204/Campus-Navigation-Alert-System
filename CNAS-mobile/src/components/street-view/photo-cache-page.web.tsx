// The web preview's hidden photo page (react-native-webview has no web version): the same /app/photo-viewer page in a
// hidden iframe, spoken to with postMessage. The phone uses photo-cache-page.tsx.
import { useEffect, useRef } from 'react';

import { cacheCommandMessage, parseSphereMessage, SITE_ORIGIN, VIEWER_URL, type CachePageProps } from './photo-sphere-shared';

export function PhotoCachePage({ command, onMessage }: CachePageProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  const queued = useRef<object | null>(null);
  const onMessageRef = useRef(onMessage);
  useEffect(() => {
    onMessageRef.current = onMessage;
  });

  const send = (message: object) => {
    if (!ready.current) {
      queued.current = message;
      return;
    }
    frame.current?.contentWindow?.postMessage(message, SITE_ORIGIN);
  };

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (event.origin !== SITE_ORIGIN || event.source !== frame.current?.contentWindow) return;
      const message = parseSphereMessage(event.data);
      if (!message) return;
      if (message.type === 'ready') {
        ready.current = true;
        const waiting = queued.current;
        queued.current = null;
        if (waiting) send(waiting);
      }
      onMessageRef.current?.(message);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);

  useEffect(() => {
    if (command) send(cacheCommandMessage(command));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command?.key]);

  return (
    <iframe
      ref={frame}
      src={VIEWER_URL}
      title="Street view photos"
      aria-hidden
      tabIndex={-1}
      style={{ position: 'absolute', width: 1, height: 1, opacity: 0, border: 0, pointerEvents: 'none', left: 0, bottom: 0 }}
    />
  );
}
