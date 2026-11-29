import { useEffect, useRef, type ComponentType, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { WebView as WebViewClass, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

import { parseSphereMessage, routeCommand, SITE_ORIGIN, sphereCommand, VIEWER_URL, type SphereProps } from './photo-sphere-shared';

export type { SphereMessage, SphereRequest, SphereRoute } from './photo-sphere-shared';

// The package types WebView as a class whose props are `WebViewProps & undefined`, which TypeScript 6 reads as
// never; this is the same component with its props typed.
type WebViewHandle = { injectJavaScript: (script: string) => void };
const WebView = WebViewClass as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>;

/** The 360° viewer: the website's /app/photo-viewer page in a WebView. Messages wait until the page is ready. */
export function PhotoSphere({ request, route, routeKey, onMessage }: SphereProps) {
  const view = useRef<WebViewHandle>(null);
  const ready = useRef(false);
  const queued = useRef<object[]>([]);

  const send = (command: object) => {
    if (!ready.current) {
      queued.current.push(command);
      return;
    }
    view.current?.injectJavaScript(`window.cnasPhotoViewer && window.cnasPhotoViewer.receive(${JSON.stringify(command)}); true;`);
  };

  useEffect(() => {
    send(sphereCommand(request));
    // Only a new request is sent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.key]);

  // A reroute: the arrows follow the new route (the first request already carries the route).
  const firstRoute = useRef(true);
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    send(routeCommand(route));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  const received = (event: WebViewMessageEvent) => {
    const message = parseSphereMessage(event.nativeEvent.data);
    if (!message) return;
    if (message.type === 'ready') {
      ready.current = true;
      const commands = queued.current;
      queued.current = [];
      commands.forEach(send);
    }
    onMessage(message);
  };

  // The page failed to load (no connection, server error) or the WebView's renderer was killed: the viewer is gone.
  const failed = () => {
    ready.current = false;
    onMessage({ type: 'failed' });
  };

  return (
    <WebView
      ref={view}
      source={{ uri: VIEWER_URL }}
      originWhitelist={[SITE_ORIGIN]}
      onMessage={received}
      onError={failed}
      onHttpError={failed}
      onRenderProcessGone={failed}
      onContentProcessDidTerminate={failed}
      style={styles.web}
      containerStyle={styles.web}
      javaScriptEnabled
      domStorageEnabled
      overScrollMode="never"
      bounces={false}
      setSupportMultipleWindows={false}
    />
  );
}

const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: '#0a0a0a' } });
