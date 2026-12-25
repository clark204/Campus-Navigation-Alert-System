import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { chime } from '@/lib/alarm';
import { alertKind, alertTime, isWarning } from '@/lib/alert-rules';
import { useAlerts } from '@/lib/alerts';
import { useToasts } from '@/lib/toasts';
import type { Alert } from '@/lib/types';
import { colors, type } from '@/theme';
import { useAlertsHref } from './alerts-screen';
import { alertIcon } from './icon';
import { Kind } from './pieces';
import { Button } from './ui';

/**
 * What an alert below an emergency shows (lib/alert-rules.ts): a warning comes up from below (orange, with the chime,
 * until OK), an advisory is a toast (yellow, closes by itself), and so is the end of any alert (green). Once per alert
 * version on this phone. Details, or a press on the toast, opens the Alerts page, where every alert stays listed.
 */
export function AlertToasts() {
  const { toastAlert, markToasted, takeover, banner } = useAlerts();
  const { show } = useToasts();
  const alertsHref = useAlertsHref();
  const [warning, setWarning] = useState<Alert | null>(null);

  // A new warning opens the popup; markToasted (below) then takes it off `toastAlert`, so OK closes it for good.
  if (toastAlert && isWarning(toastAlert) && warning?.version !== toastAlert.version) setWarning(toastAlert);

  const version = toastAlert?.version ?? null;
  useEffect(() => {
    if (!toastAlert) return;
    if (isWarning(toastAlert)) {
      chime();
    } else {
      const over = toastAlert.status === 'resolved';
      show({
        tone: over ? 'alertClear' : 'alertAdvisory',
        key: 'alert',
        icon: alertIcon(toastAlert),
        kind: alertKind(toastAlert),
        title: toastAlert.title,
        body: over ? toastAlert.resolved_message : toastAlert.what_to_do || toastAlert.message,
        onPress: () => router.push(alertsHref),
      });
    }
    markToasted(toastAlert);
    // Only a new version shows again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  // Gone once the warning ends or becomes an emergency.
  const open = warning !== null && takeover === null && banner?.version === warning.version;
  return (
    <WarningPopup
      alert={open ? warning : null}
      onClose={() => setWarning(null)}
      onDetails={() => {
        setWarning(null);
        router.push(alertsHref);
      }}
    />
  );
}

function WarningPopup({ alert, onClose, onDetails }: { alert: Alert | null; onClose: () => void; onDetails: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={alert !== null} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {alert && (
        <View style={styles.shade}>
          <View style={[styles.pop, { marginBottom: 14 + insets.bottom }]} accessibilityViewIsModal accessibilityLiveRegion="assertive">
            <View style={styles.head}>
              <Kind icon={alertIcon(alert)} level={alert.is_drill ? 'drill' : 'warning'} />
              <View style={styles.flex}>
                <Text style={type.heading} accessibilityRole="header">
                  {alert.title}
                </Text>
                <Text style={type.small}>
                  {alertKind(alert)}, sent {alertTime(alert.sent_at)}
                </Text>
              </View>
            </View>
            <Text style={type.body}>{alert.what_to_do || alert.message}</Text>
            <View style={styles.row}>
              <Button title="OK" grow onPress={onClose} />
              <Button title="Details" variant="quiet" grow onPress={onDetails} />
            </View>
          </View>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(33,12,17,0.45)' },
  pop: { gap: 14, marginHorizontal: 14, padding: 18, borderRadius: 24, borderWidth: 2, borderColor: colors.warning, backgroundColor: colors.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', gap: 12 },
});
