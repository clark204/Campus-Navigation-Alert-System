import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { savedAtLabel, type Resource } from '@/lib/portal-data';
import { colors, radius, space, type } from '@/theme';
import { Icon } from './icon';
import { Button } from './ui';

/** Re-render every minute, so "Now" and the next class move on while a screen is open. */
export function useMinute() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), 60 * 1000);
    return () => clearInterval(timer);
  }, []);
}

/** Loading the first time, or the last load failed: say which copy is on screen, with Try again. */
export function LoadState({ resource, onRetry, what }: { resource: Resource<unknown>; onRetry: () => void; what: string }) {
  if (resource.data === null && resource.loading) return <ActivityIndicator color={colors.primary} style={styles.spinner} />;
  if (!resource.error) return null;
  return (
    <View style={styles.offline} accessibilityLiveRegion="polite">
      <View style={styles.offlineRow}>
        <Icon name="history" size={22} color={colors.primary} />
        <Text style={[type.small, styles.flex, { color: colors.text }]}>
          {resource.data !== null ? `Showing your ${what} from ${savedAtLabel(resource.savedAt)}. ${resource.error}` : resource.error}
        </Text>
      </View>
      <Button title={resource.loading ? 'Loading…' : 'Try again'} variant="link" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  spinner: { marginVertical: space.lg },
  offline: { paddingHorizontal: space.md, paddingTop: 14, paddingBottom: 2, borderRadius: radius.md, backgroundColor: colors.road },
  offlineRow: { flexDirection: 'row', gap: 12 },
});
