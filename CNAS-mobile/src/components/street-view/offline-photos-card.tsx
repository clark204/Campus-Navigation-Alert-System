import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius, space, type } from '@/theme';

import { Icon } from '../icon';
import { PhotoCachePage } from './photo-cache-page';
import type { CacheCommand, SphereMessage } from './photo-sphere-shared';

// The phone copies are 0.5–0.56 MB each (CNAS-web docs/navigation.md "Sharp copies").
const PHONE_COPY_MB = 0.55;
const photos = (count: number) => `${count} photo${count === 1 ? '' : 's'}`;
const size = (count: number) => `about ${Math.max(1, Math.round(count * PHONE_COPY_MB))} MB`;

type Status = { saved: number; total: number; offline: boolean; available: boolean };
type State = { phase: 'checking' | 'ready' | 'saving' | 'failed'; status: Status | null; done: number };

/**
 * Account → "Street view photos" (signed-in students and faculty; guests get the automatic cache only): saves every
 * 360° photo's phone copy on this phone, with progress, or removes them. The work happens in the website's photo
 * page, hidden (photo-cache-page.tsx), whose storage the viewer reads too; photos added later are topped up whenever
 * street view opens (CNAS-web photo-cache.js savedOffline).
 */
export function OfflinePhotosCard() {
  const [command, setCommand] = useState<CacheCommand>({ key: 1, type: 'cacheStatus' });
  const [state, setState] = useState<State>({ phase: 'checking', status: null, done: 0 });
  // Try again loads the page again (a new WebView), which then asks how many photos are kept.
  const [page, setPage] = useState(0);
  const ask = (type: 'saveAll' | 'forgetSaved' | 'cacheStatus') => setCommand((last) => ({ key: last.key + 1, type }));

  const received = (message: SphereMessage) => {
    if (message.type === 'cache') setState({ phase: 'ready', status: message, done: 0 });
    else if (message.type === 'saving') setState((last) => ({ ...last, phase: 'saving', done: message.done }));
    else if (message.type === 'failed') setState((last) => ({ ...last, phase: 'failed' }));
  };

  const { phase, status, done } = state;
  const total = status?.total ?? 0;
  const saved = status?.saved ?? 0;
  const missing = total - saved;
  const filled = phase === 'saving' ? done : saved;

  let text: string;
  if (phase === 'checking') text = 'Checking the photos on this phone…';
  else if (phase === 'failed') text = "Couldn't reach the photos. Check your connection and try again.";
  else if (status && !status.available) text = "This phone can't keep photos for the app.";
  else if (!total) text = 'There are no street view photos yet.';
  else if (phase === 'saving') text = `Saving photos… ${done} of ${total}. Keep this screen open.`;
  else if (missing <= 0) text = `All ${photos(total)} are saved on this phone.${status?.offline ? ' New photos are added when you open street view.' : ''}`;
  else text = saved ? `${saved} of ${photos(total)} saved on this phone.` : `No photos saved on this phone yet (${photos(total)} in all).`;

  const canSave = phase === 'ready' && Boolean(status?.available) && missing > 0;
  const canRemove = phase === 'ready' && saved > 0;
  const showBar = total > 0 && Boolean(status?.available) && phase !== 'failed';

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={styles.icon}>
          <Icon name="sphere" size={22} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={type.label}>Street view photos</Text>
          <Text style={styles.text}>Save every 360° photo on this phone, so street view opens at once, even on a weak signal. Photos you open and the ones on your route are kept anyway.</Text>
        </View>
      </View>

      <Text style={styles.status} accessibilityLiveRegion="polite">
        {text}
      </Text>
      {showBar && (
        <View
          style={styles.bar}
          accessibilityRole="progressbar"
          accessibilityLabel="Street view photos saved"
          accessibilityValue={{ min: 0, max: total, now: filled }}>
          <View style={[styles.fill, { width: `${total ? Math.round((filled / total) * 100) : 0}%` }]} />
        </View>
      )}

      {(canSave || canRemove || phase === 'saving' || phase === 'failed') && (
        <View style={styles.actions}>
          {(canSave || phase === 'saving') && (
            <Pressable
              onPress={() => {
                setState((last) => ({ ...last, phase: 'saving', done: 0 }));
                ask('saveAll');
              }}
              disabled={!canSave}
              accessibilityRole="button"
              style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed, !canSave && styles.disabled]}>
              {phase === 'saving' && <ActivityIndicator color={colors.white} size="small" />}
              <Text style={styles.primaryText}>{phase === 'saving' ? 'Saving…' : saved ? `Save the other ${photos(missing)} (${size(missing)})` : `Save all photos (${size(total)})`}</Text>
            </Pressable>
          )}
          {phase === 'failed' && (
            <Pressable
              onPress={() => {
                setState({ phase: 'checking', status: null, done: 0 });
                setPage((last) => last + 1);
                ask('cacheStatus');
              }}
              accessibilityRole="button"
              style={styles.secondary}>
              <Text style={styles.secondaryText}>Try again</Text>
            </Pressable>
          )}
          {canRemove && (
            <Pressable onPress={() => ask('forgetSaved')} accessibilityRole="button" style={styles.secondary}>
              <Text style={styles.secondaryText}>Remove saved photos</Text>
            </Pressable>
          )}
        </View>
      )}

      <PhotoCachePage key={page} command={command} onMessage={received} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3ECEA' },
  text: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.muted },
  status: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.text, marginTop: space.xs },
  bar: { height: 8, borderRadius: 999, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999, backgroundColor: colors.primary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  primary: { minHeight: 48, borderRadius: radius.sm, backgroundColor: colors.primary, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  primaryPressed: { backgroundColor: colors.primaryHover },
  primaryText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.white },
  disabled: { opacity: 0.7 },
  secondary: { minHeight: 48, borderRadius: radius.sm, paddingHorizontal: space.sm, justifyContent: 'center' },
  secondaryText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
});
