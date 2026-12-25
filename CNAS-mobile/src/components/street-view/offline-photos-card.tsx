import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, space, type } from '@/theme';

import { Button } from '../ui';
import { PhotoCachePage } from './photo-cache-page';
import type { CacheCommand, SphereMessage } from './photo-sphere-shared';

// The phone copies are 0.5–0.56 MB each (CNAS-web docs/navigation.md "Sharp copies").
const PHONE_COPY_MB = 0.55;
const photos = (count: number) => `${count} photo${count === 1 ? '' : 's'}`;
const size = (count: number) => `about ${Math.max(1, Math.round(count * PHONE_COPY_MB))} MB`;

type Status = { saved: number; total: number; offline: boolean; available: boolean };
type State = { phase: 'checking' | 'ready' | 'saving' | 'failed'; status: Status | null; done: number };

/**
 * Account → "360° photos", a part of the "On this phone" card (signed-in students and faculty; guests get the automatic cache only): saves every
 * 360° photo's phone copy on this phone, with progress, or removes them. The work happens in the website's photo
 * page, hidden (photo-cache-page.tsx), whose storage the viewer reads too; photos added later are topped up whenever
 * street view opens (CNAS-web photo-cache.js savedOffline).
 */
export function OfflinePhotos() {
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
  else if (!total) text = 'There are no 360° photos yet.';
  else if (phase === 'saving') text = `Saving photos… ${done} of ${total}. Keep this screen open.`;
  else if (missing <= 0) text = `Saved on this phone, ${size(total)}`;
  else text = saved ? `${saved} of ${photos(total)} saved on this phone.` : 'Save them once and they open without internet.';

  const canSave = phase === 'ready' && Boolean(status?.available) && missing > 0;
  const canRemove = phase === 'ready' && saved > 0;
  const showBar = total > 0 && Boolean(status?.available) && phase !== 'failed';

  return (
    <View style={styles.block}>
      <Text style={type.row}>360° photos</Text>
      <Text style={type.small} accessibilityLiveRegion="polite">
        {text}
      </Text>
      {showBar && (phase === 'saving' || saved > 0) && (
        <View style={styles.bar} accessibilityRole="progressbar" accessibilityLabel="360° photos saved" accessibilityValue={{ min: 0, max: total, now: filled }}>
          <View style={[styles.fill, { width: `${total ? Math.round((filled / total) * 100) : 0}%` }]} />
        </View>
      )}

      {(canSave || canRemove || phase === 'saving' || phase === 'failed') && (
        <View style={styles.actions}>
          {(canSave || phase === 'saving') && (
            <Button
              title={saved ? `Save the other ${missing} (${size(missing)})` : `Save them all (${size(total)})`}
              variant="quiet"
              slim
              loading={phase === 'saving'}
              loadingTitle="Saving…"
              onPress={() => {
                setState((last) => ({ ...last, phase: 'saving', done: 0 }));
                ask('saveAll');
              }}
            />
          )}
          {phase === 'failed' && (
            <Button
              title="Try again"
              variant="quiet"
              slim
              onPress={() => {
                setState({ phase: 'checking', status: null, done: 0 });
                setPage((last) => last + 1);
                ask('cacheStatus');
              }}
            />
          )}
          {canRemove && <Button title="Remove" variant="link" onPress={() => ask('forgetSaved')} />}
        </View>
      )}

      <PhotoCachePage key={page} command={command} onMessage={received} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { paddingHorizontal: space.md, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  bar: { height: 12, marginTop: 10, borderRadius: 9, backgroundColor: colors.road, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 9, backgroundColor: colors.amber },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginTop: 10 },
});
