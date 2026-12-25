import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Kind, Paper, Row } from '@/components/pieces';
import { LoadState } from '@/components/portal-parts';
import { Body, Button, Notice, Screen } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { bellStore, useResource } from '@/lib/portal-data';
import type { BellNotification } from '@/lib/types';
import { type } from '@/theme';

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : '';

/**
 * The notification bell, like the web's: the newest 8, unread ones marked. Opening "The administrator replied" marks
 * it read and shows the message on Help & contact.
 */
export default function Notifications() {
  const bell = useResource(bellStore);
  const [error, setError] = useState<string | null>(null);
  const items = bell.data?.data ?? [];
  const unread = bell.data?.unread_count ?? 0;

  const markRead = (ids: string[] | 'all', count: number) => {
    const current = bellStore.get().data;
    if (!current) return;
    bellStore.set({
      unread_count: count,
      data: current.data.map((item) => (ids === 'all' || ids.includes(item.id) ? { ...item, read: true } : item)),
    });
  };

  const open = async (item: BellNotification) => {
    setError(null);
    if (!item.read) {
      try {
        const result = await api<{ unread_count: number }>(`/notifications/${item.id}/read`, { method: 'POST' });
        markRead([item.id], result.unread_count);
      } catch {
        // Opening still works; it stays unread until the next try.
      }
    }
    if (item.kind === 'concern_reply') router.push({ pathname: '/portal/help', params: item.concern_id ? { concern: String(item.concern_id) } : {} });
  };

  const readAll = async () => {
    setError(null);
    try {
      await api('/notifications/read', { method: 'POST' });
      markRead('all', 0);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  return (
    <Screen title="Notifications" onRefresh={() => bellStore.load(true)} refreshing={bell.loading && bell.data !== null} action={unread > 0 ? <View style={styles.readAll}><Button title="Mark all read" variant="link" onPress={readAll} /></View> : undefined}>
      <LoadState resource={bell} what="notifications" onRetry={() => bellStore.load(true)} />
      {error ? <Notice tone="error">{error}</Notice> : null}

      {bell.data && items.length === 0 && (
        <Paper pad style={styles.empty}>
          <Text style={type.heading}>Nothing new</Text>
          <Body muted>When the administrator replies to a message you sent, it shows here.</Body>
        </Paper>
      )}

      {items.length > 0 && (
        <Paper>
          {items.map((item, index) => (
            <Row
              key={item.id}
              first={index === 0}
              lit={!item.read}
              icon={<Kind icon="chat" level="plain" size={44} />}
              title={item.title}
              detail={`${item.body.length > 110 ? `${item.body.slice(0, 110).trimEnd()}…` : item.body}\n${when(item.created_at)}`}
              label={`${item.read ? '' : 'New. '}${item.title}. ${item.body}`}
              onPress={() => open(item)}
            />
          ))}
        </Paper>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: { gap: 4 },
  readAll: { paddingRight: 12 },
});
