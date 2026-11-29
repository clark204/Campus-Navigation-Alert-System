// The web preview's 360° viewer (react-native-webview has no web version): the same /app/photo-viewer page in an
// iframe, spoken to with postMessage. The phone uses photo-sphere.tsx.
import { useEffect, useRef } from 'react';

import { parseSphereMessage, routeCommand, SITE_ORIGIN, sphereCommand, VIEWER_URL, type SphereProps } from './photo-sphere-shared';

export type { SphereMessage, SphereRequest, SphereRoute } from './photo-sphere-shared';

export function PhotoSphere({ request, route, routeKey, onMessage }: SphereProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  const queued = useRef<object[]>([]);
  const onMessageRef = useRef(onMessage);
  useEffect(() => {
    onMessageRef.current = onMessage;
  });

  const send = (command: object) => {
    if (!ready.current) {
      queued.current.push(command);
      return;
    }
    frame.current?.contentWindow?.postMessage(command, SITE_ORIGIN);
  };

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (event.origin !== SITE_ORIGIN || event.source !== frame.current?.contentWindow) return;
      const message = parseSphereMessage(event.data);
      if (!message) return;
      if (message.type === 'ready') {
        ready.current = true;
        const commands = queued.current;
        queued.current = [];
        commands.forEach(send);
      }
      onMessageRef.current(message);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);

  useEffect(() => {
    send(sphereCommand(request));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.key]);

  const firstRoute = useRef(true);
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    send(routeCommand(route));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  return (
    <iframe
      ref={frame}
      src={VIEWER_URL}
      title="360° photo"
      allow="fullscreen"
      style={{ border: 0, width: '100%', height: '100%', backgroundColor: '#0a0a0a', display: 'block', flex: 1 }}
    />
  );
}
