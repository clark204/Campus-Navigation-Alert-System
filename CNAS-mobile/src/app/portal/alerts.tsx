import { router } from 'expo-router';

import { ActiveAlertPanel, useLiveAlerts } from '@/components/alert-admin/active-alert-panel';
import { Paper, Row } from '@/components/pieces';
import { LoadState } from '@/components/portal-parts';
import { Body, Screen } from '@/components/ui';
import { alertsStore } from '@/lib/admin';
import { useResource } from '@/lib/portal-data';

/**
 * "Emergency alerts" for faculty and staff the admin trusts (Portal\AlertController on the web): send an alert (it goes
 * out at once) and end the active one. Editing the words stays with the administrator.
 */
export default function PortalAlerts() {
  const overview = useResource(alertsStore);
  useLiveAlerts();

  return (
    <Screen title="Emergency alerts" onRefresh={() => alertsStore.load(true)} refreshing={false}>
      <Body muted>You may send alerts. They go to everyone at once, with your name.</Body>
      <LoadState resource={overview} what="alerts" onRetry={() => alertsStore.load(true)} />
      <ActiveAlertPanel overview={overview.data} area="/portal" />
      <Paper>
        <Row first icon="history" title="Past alerts" detail="What was sent, and how it ended" onPress={() => router.push('/portal/alert-history')} />
      </Paper>
    </Screen>
  );
}
