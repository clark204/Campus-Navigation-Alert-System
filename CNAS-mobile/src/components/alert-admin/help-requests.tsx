import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { handleHelpRequest, type HelpRequest, type ManagedAlert } from '@/lib/admin';
import { ApiError, errorMessage } from '@/lib/api';
import { lettersOf } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { useToast } from '@/lib/toasts';
import type { User } from '@/lib/types';
import { colors, fonts, space, type } from '@/theme';
import { Face, Paper, Tag, type FaceRole } from '../pieces';
import { Button } from '../ui';
import { HelpMap, isStale } from './help-map';

const ago = (iso: string, now = Date.now()) => {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  return `${Math.floor(seconds / 3600)} h`;
};

const ROLES: Record<string, User['role']> = { student: 'student', faculty: 'faculty', staff: 'staff', administrator: 'admin' };
/** The colour of a face from the role's name, as the server writes it ("Student"). Anyone else is a guest. */
export const faceRole = (role: string): FaceRole => ROLES[role.toLowerCase()] ?? 'guest';

/**
 * The help queue, like the web's (admin/alert-help-panel): the map with everyone who asked, then each open request, the
 * longest waiting first: what they wrote, how fresh their location is, "On my way" (they read "<you> is on the way") and
 * "Helped". The helped ones follow in one line each.
 */
export function HelpRequestsSection({ alert, requests, onChanged }: { alert: ManagedAlert | null | undefined; requests: HelpRequest[]; onChanged: () => void }) {
  const open = requests.filter((request) => request.status !== 'helped');
  const helped = requests.filter((request) => request.status === 'helped');
  if (requests.length === 0) return null;

  return (
    <Paper>
      <View style={styles.head} accessibilityLiveRegion="assertive">
        <Text style={[type.heading, styles.flex]} accessibilityRole="header">
          {open.length > 0 ? 'Needs help now' : 'Everyone who asked was helped'}
        </Text>
        {open.length > 0 && <Tag title={String(open.length)} tone="red" />}
      </View>
      {open.length > 0 && (
        <HelpMap
          incident={alert?.latitude != null && alert.longitude != null ? [alert.longitude, alert.latitude] : null}
          radius={alert?.danger_radius_m ?? null}
          buildingCodes={alert?.building_codes ?? []}
          requests={requests}
        />
      )}
      {open.map((request, index) => (
        <HelpCard key={request.id} first={index === 0} alertId={alert?.id ?? null} request={request} onChanged={onChanged} />
      ))}
      {helped.length > 0 && (
        <Text style={styles.helped}>Helped: {helped.map((request) => `${request.name} (by ${request.helped_by_name ?? 'a deleted account'})`).join(', ')}</Text>
      )}
    </Paper>
  );
}

function HelpCard({ alertId, request, first, onChanged }: { alertId: number | null; request: HelpRequest; first: boolean; onChanged: () => void }) {
  const { user } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState<'respond' | 'helped' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const responding = request.status === 'responding';
  const mine = responding && request.responder_id === user?.id;

  const act = async (action: 'respond' | 'helped') => {
    if (alertId === null) return;
    setBusy(action);
    setError(null);
    try {
      await handleHelpRequest(alertId, request.id, action);
      toast(action === 'respond' ? `${request.name} can read that you are on the way.` : `${request.name} is marked as helped.`);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : errorMessage(failure));
    } finally {
      setBusy(null);
      onChanged();
    }
  };

  const near = request.accuracy_m ? `, within ${request.accuracy_m} m` : '';
  const stale = isStale(request);
  const location = request.latitude === null ? 'No location shared.' : `Location ${ago(request.located_at!)} ago${near}`;
  const state = responding ? `${mine ? 'You are' : `${request.responder_name ?? 'An administrator'} is`} on the way` : `Waiting for ${ago(request.asked_at)}`;

  return (
    <View style={[styles.card, !first && styles.line]}>
      <View style={styles.person}>
        <Face letters={lettersOf(request.name)} role={faceRole(request.role)} />
        <View style={styles.flex}>
          <Text style={type.row}>{request.name}</Text>
          <Text style={type.small}>{[request.role, request.college].filter(Boolean).join(', ')}</Text>
        </View>
      </View>
      {request.note ? <Text style={type.body}>{request.note}</Text> : null}
      <Text style={[styles.state, { color: responding ? colors.safe : colors.alarm }]}>{state}</Text>
      <Text style={[type.small, stale && request.latitude !== null && styles.stale]}>{location}</Text>
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.actions}>
        {!mine && (
          <Button title={responding ? 'Take over' : 'On my way'} slim grow variant={responding ? 'quiet' : 'primary'} loading={busy === 'respond'} disabled={busy !== null} onPress={() => act('respond')} />
        )}
        <Button title="Helped" icon="check" slim grow variant={mine ? 'primary' : 'quiet'} loading={busy === 'helped'} disabled={busy !== null} onPress={() => act('helped')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: space.md, paddingVertical: 12 },
  card: { gap: 8, padding: space.md },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  state: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
  stale: { fontFamily: fonts.semibold, color: colors.onAdvisoryTint },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  helped: { ...type.small, padding: space.md, borderTopWidth: 1, borderTopColor: colors.border },
});
