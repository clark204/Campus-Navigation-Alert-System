import { useEffect, useRef, type ComponentType, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { WebView as WebViewClass, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

import { cacheCommandMessage, parseSphereMessage, SITE_ORIGIN, VIEWER_URL, type CachePageProps } from './photo-sphere-shared';

// Typed like photo-sphere.tsx (the package's class types collapse to never under TypeScript 6).
type WebViewHandle = { injectJavaScript: (script: string) => void };
const WebView = WebViewClass as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>;

/**
 * The website's photo page, hidden (1 px, see-through), only to fill the 360° photo cache on this phone: the photos
 * live in the WebView's storage, which the viewer (photo-sphere.tsx) reads too. It never opens a viewer, so the photo
 * library is not loaded. Commands wait until the page is ready; each new `command.key` is sent once.
 */
export function PhotoCachePage({ command, onMessage }: CachePageProps) {
  const view = useRef<WebViewHandle>(null);
  const ready = useRef(false);
  const queued = useRef<object | null>(null);

  const send = (message: object) => {
    if (!ready.current) {
      queued.current = message;
      return;
    }
    view.current?.injectJavaScript(`window.cnasPhotoViewer && window.cnasPhotoViewer.receive(${JSON.stringify(message)}); true;`);
  };

  useEffect(() => {
    if (command) send(cacheCommandMessage(command));
    // Only a new command is sent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command?.key]);

  const received = (event: WebViewMessageEvent) => {
    const message = parseSphereMessage(event.nativeEvent.data);
    if (!message) return;
    if (message.type === 'ready') {
      ready.current = true;
      const waiting = queued.current;
      queued.current = null;
      if (waiting) send(waiting);
    }
    onMessage?.(message);
  };

  const failed = () => {
    ready.current = false;
    onMessage?.({ type: 'failed' });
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
      style={styles.hidden}
      containerStyle={styles.hidden}
      javaScriptEnabled
      domStorageEnabled
      setSupportMultipleWindows={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    />
  );
}

const styles = StyleSheet.create({ hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, left: 0, bottom: 0 } });
