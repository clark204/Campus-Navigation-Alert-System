import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';

import { api, errorMessage } from '@/lib/api';
import { readJson, writeJson } from '@/lib/storage';
import type { EmergencyContact } from '@/lib/types';
import { colors, fonts, space, type } from '@/theme';
import { Icon } from './icon';
import { Group, Paper, Row } from './pieces';
import { Button } from './ui';

// The last list, so the numbers still show without internet (when they matter most).
const CACHE_KEY = 'cnas.emergency-contacts';

type Loaded = { contacts: EmergencyContact[] | null; error: string | null };

async function fetchContacts(): Promise<Loaded> {
  try {
    const { data } = await api<{ data: EmergencyContact[] }>('/emergency-contacts');
    writeJson(CACHE_KEY, data);
    return { contacts: data, error: null };
  } catch (failure) {
    return { contacts: await readJson<EmergencyContact[] | null>(CACHE_KEY, null), error: errorMessage(failure) };
  }
}

/** The emergency numbers from GET /api/emergency-contacts. Tap one to call it. */
export function EmergencyContacts() {
  const [contacts, setContacts] = useState<EmergencyContact[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const apply = useCallback((result: Loaded) => {
    // A failed load keeps what is already on screen, else the saved copy.
    setContacts((current) => (result.error ? (current ?? result.contacts) : result.contacts));
    setError(result.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchContacts().then(apply);
  }, [apply]);

  const retry = () => {
    setLoading(true);
    setError(null);
    fetchContacts().then(apply);
  };

  return (
    <Group title="Emergency numbers">
      {contacts === null && loading && <ActivityIndicator color={colors.primary} style={styles.spinner} />}
      {contacts?.length === 0 && <Text style={[type.small, styles.note]}>No emergency numbers have been added yet.</Text>}
      {contacts && contacts.length > 0 && (
        <Paper>
          {contacts.map((contact, index) => (
            <Row
              key={contact.id}
              first={index === 0}
              icon="phone"
              title={contact.name}
              detail={contact.note ? `${contact.phone}\n${contact.note}` : contact.phone}
              label={`Call ${contact.name}, ${contact.phone}`}
              onPress={() => Linking.openURL(contact.tel)}
              end={
                <View style={styles.call}>
                  <Icon name="phone" size={18} color={colors.white} strokeWidth={2.2} />
                  <Text style={styles.callText}>Call</Text>
                </View>
              }
            />
          ))}
        </Paper>
      )}
      {error && (
        <View style={styles.failed}>
          <Text style={[type.small, styles.flex]}>
            {contacts ? 'These may be out of date. ' : 'Can’t load the emergency numbers. '}
            {error}
          </Text>
          <Button title={loading ? 'Loading…' : 'Try again'} variant="link" onPress={retry} />
        </View>
      )}
    </Group>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  spinner: { alignSelf: 'flex-start', marginVertical: space.sm },
  note: { paddingHorizontal: 4 },
  call: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.safe },
  callText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.white },
  failed: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: 4 },
});
