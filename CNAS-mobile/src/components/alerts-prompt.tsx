import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { usePush } from '@/lib/push-context';
import { colors, space, type } from '@/theme';
import { Icon } from './icon';
import { Kind, Paper, Row } from './pieces';
import { Button } from './ui';

/**
 * "Turn on emergency alerts": shown once after the intro, before the phone's own permission question, so people know
 * why the app asks. An emergency takeover (a Modal) still shows on top of it.
 */
export function AlertsPrompt() {
  const { turnOn, dismissPrompt } = usePush();
  const [busy, setBusy] = useState(false);

  return (
    <View style={[StyleSheet.absoluteFill, styles.screen]}>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.bell}>
            <Icon name="bell" size={40} color={colors.white} strokeWidth={2} />
          </View>
          <Text style={type.title} accessibilityRole="header">
            Turn on emergency alerts
          </Text>
          <Text style={type.body}>Know about a fire, an earthquake or a storm on campus right away, even when TCC NAV is closed or your phone is locked.</Text>
          <Paper>
            <Row first lines={0} icon={<Kind icon="fire" level="emergency" />} title="Emergencies ring like an alarm" />
            <Row lines={0} icon={<Kind icon="megaphone" level="drill" />} title="Drills use a softer sound" />
            <Row lines={0} icon={<Kind icon="check" level="clear" />} title="You also hear when it is all clear" />
          </Paper>
        </ScrollView>
        <View style={styles.actions}>
          <Button
            title="Turn on alerts"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              await turnOn();
              setBusy(false);
            }}
          />
          <Button title="Not now" variant="quiet" onPress={dismissPrompt} />
          <Text style={[type.small, styles.center]}>You can change this later in the app.</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg, zIndex: 5 },
  safe: { flex: 1 },
  body: { flexGrow: 1, justifyContent: 'center', gap: 16, padding: space.lg },
  bell: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.alarm, alignItems: 'center', justifyContent: 'center' },
  actions: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: 14 },
  center: { textAlign: 'center' },
});
