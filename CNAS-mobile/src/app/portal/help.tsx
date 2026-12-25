import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { EmergencyContacts } from '@/components/emergency-contacts';
import { Icon } from '@/components/icon';
import { Chip, Chips, Face, Group, Paper, Row, Tag } from '@/components/pieces';
import { Say, WriteBar } from '@/components/talk';
import { Button, Notice, Screen } from '@/components/ui';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useLiveRefresh } from '@/lib/live-refresh';
import { bellStore } from '@/lib/portal-data';
import type { Concern, ConcernTopic } from '@/lib/types';
import { useToast } from '@/lib/toasts';
import { colors, fonts, space, type } from '@/theme';

// StoreConcernRequest::MESSAGE_MAX and the web's message rules.
const MESSAGE_MAX = 2000;

type Loaded = { concerns: Concern[]; topics: ConcernTopic[]; email: string };

const campusDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }) : '';

/**
 * "Help & contact", like the portal page, as a conversation: send a concern to Admin > Concerns (POST /api/concerns; the reply goes to the
 * account email). The newest one is open, with the administrator's replies (GET /api/concerns, which
 * also marks the reply notifications read). ?topic= picks a topic; ?message= starts the message; ?concern= (from a notification) highlights one.
 */
export default function Help() {
  const params = useLocalSearchParams<{ topic?: string; concern?: string; message?: string }>();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [topic, setTopic] = useState<string | null>(params.topic ?? null);
  // ?message= starts the message (the 360° viewer's "Report a problem with this photo").
  const [message, setMessage] = useState((params.message ?? '').slice(0, MESSAGE_MAX));
  const [errors, setErrors] = useState<{ topic?: string; message?: string }>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const toast = useToast();
  const [sending, setSending] = useState(false);

  // State is only set when the answer comes (the effect below runs it on open; pull to refresh and Try again too).
  const fetchConcerns = useCallback(
    () =>
      api<{ data: Concern[]; meta: { email: string; topics: ConcernTopic[] } }>('/concerns').then(
        (result) => {
          setLoaded({ concerns: result.data, topics: result.meta.topics, email: result.meta.email });
          setLoadError(null);
          setLoading(false);
          // Opening My messages marked the reply notifications read on the server.
          bellStore.load(true);
        },
        (failure) => {
          setLoadError(errorMessage(failure));
          setLoading(false);
        },
      ),
    [],
  );
  const load = () => {
    setLoading(true);
    fetchConcerns();
  };

  // Live: the administrator's replies and the status show on their own (on focus, every 15 s while open and in the
  // foreground, and when the app comes back). The message being written is its own state, so it is kept.
  const live = useLiveRefresh(fetchConcerns);

  const send = async () => {
    setSending(true);
    setErrors({});
    setNotice(null);
    try {
      const result = await api<{ message: string }>('/concerns', { method: 'POST', body: { topic, message } });
      toast(result.message);
      setMessage('');
      setTopic(null);
      load();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 422) setErrors({ topic: failure.field('topic'), message: failure.field('message') });
      else setNotice({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setSending(false);
    }
  };

  const concerns = loaded?.concerns ?? [];
  // The one a notification is about, else the newest: it is the open conversation. The others fold under Earlier.
  const open = concerns.find((concern) => params.concern === String(concern.id)) ?? concerns[0] ?? null;
  const earlier = concerns.filter((concern) => concern !== open);

  const trySend = () => {
    if (!topic) {
      setErrors((current) => ({ ...current, topic: 'Pick what it is about first.' }));
      return;
    }
    send();
  };

  return (
    <Screen
      title="Help & contact"
      onRefresh={live.refresh}
      refreshing={live.refreshing}
      foot={
        loaded ? (
          <WriteBar
            value={message}
            onChange={(text) => {
              setMessage(text);
              setErrors(({ message: _, ...rest }) => rest);
            }}
            onSend={trySend}
            busy={sending}
            maxLength={MESSAGE_MAX}
            placeholder="Write a message"
            label="Message to the administrator"
          />
        ) : undefined
      }>
      {loaded === null && loading && <ActivityIndicator color={colors.primary} style={styles.spinner} />}
      {loadError && (
        <View>
          <Notice tone="error">{loadError}</Notice>
          <Button title="Try again" variant="link" onPress={load} />
        </View>
      )}

      {loaded && open && <Conversation concern={open} />}

      {loaded && (
        <View style={styles.ask}>
          <Text style={open ? type.row : type.heading} accessibilityRole="header">
            {open ? 'Something else?' : 'What do you need help with?'}
          </Text>
          <View accessibilityRole="radiogroup">
            <Chips>
              {loaded.topics.map((option) => (
                <Chip
                  key={option.value}
                  title={option.label}
                  role="radio"
                  on={topic === option.value}
                  onPress={() => {
                    setTopic(option.value);
                    setErrors(({ topic: _, ...rest }) => rest);
                  }}
                />
              ))}
            </Chips>
          </View>
          {errors.topic ?? errors.message ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {errors.topic ?? errors.message}
            </Text>
          ) : (
            <Text style={type.small}>
              {message.length > MESSAGE_MAX - 200 ? `${MESSAGE_MAX - message.length} characters left` : `Pick what it is about, then write below. The answer shows here and goes to ${loaded.email}.`}
            </Text>
          )}
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        </View>
      )}

      {earlier.length > 0 && (
        <Group title="Earlier">
          <Paper>
            {earlier.map((concern, index) => (
              <Earlier key={concern.id} concern={concern} first={index === 0} />
            ))}
          </Paper>
        </Group>
      )}

      <EmergencyContacts />
    </Screen>
  );
}

const statusOf = (concern: Concern) => (concern.status === 'resolved' ? 'Resolved' : concern.replies.length > 0 ? 'Answered' : 'Waiting for an answer');

/** One concern as a conversation: what you wrote, then what the administrator said. */
function Conversation({ concern, inside }: { concern: Concern; inside?: boolean }) {
  return (
    <View style={styles.talk}>
      {!inside && (
        <View style={styles.talkHead}>
          <Tag title={concern.topic_label} tone="plain" />
          <Text style={type.small}>{campusDate(concern.sent_at)}</Text>
        </View>
      )}
      <Say me>{concern.message}</Say>
      {concern.replies.map((reply) => (
        <View key={reply.id} style={styles.replyBox}>
          <View style={styles.reply}>
            <Face letters="TCC" role="admin" size={36} />
            <Say style={styles.replySay}>{reply.message}</Say>
          </View>
          <Text style={[type.small, styles.replyFrom]}>The administrator, {campusDate(reply.sent_at)}</Text>
        </View>
      ))}
      {(concern.replies.length === 0 || concern.status === 'resolved') && <Text style={[type.small, concern.replies.length === 0 && styles.right]}>{statusOf(concern)}</Text>}
    </View>
  );
}

function Earlier({ concern, first }: { concern: Concern; first: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <View>
      <Row
        first={first}
        title={concern.topic_label}
        detail={`${campusDate(concern.sent_at)}, ${statusOf(concern).toLowerCase()}`}
        label={`${concern.topic_label}, ${campusDate(concern.sent_at)}, ${statusOf(concern)}. ${shown ? 'Close' : 'Open'}`}
        end={<Icon name={shown ? 'up' : 'down'} size={20} color={colors.faint} strokeWidth={2.2} />}
        onPress={() => setShown(!shown)}
      />
      {shown && (
        <View style={styles.earlier}>
          <Conversation concern={concern} inside />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  spinner: { marginVertical: space.lg },
  ask: { gap: 12 },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error },
  talk: { gap: 12 },
  talkHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  replyBox: { gap: 4 },
  reply: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  replySay: { flexShrink: 1 },
  replyFrom: { paddingLeft: 44 },
  right: { textAlign: 'right' },
  earlier: { paddingHorizontal: space.md, paddingBottom: space.md },
});
