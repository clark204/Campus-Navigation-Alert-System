import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';

import { campusDateTime, concernsStore, type ConcernConversation, type ConcernPage, type ConcernRow } from '@/lib/admin';
import { useReportArrivals } from '@/lib/admin-reports';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useLiveRefresh } from '@/lib/live-refresh';
import { lettersOf } from '@/lib/roles';
import { useToast } from '@/lib/toasts';
import { colors, fonts, space, type } from '@/theme';
import { faceRole } from '../alert-admin/help-requests';
import { Chip, ChipSlide, Face, Paper, Row, Sides, Tag } from '../pieces';
import { Say, WriteBar } from '../talk';
import { Body, Button, Checkbox, Notice, Screen, Title } from '../ui';
import { waited } from './analytics';

type Folder = 'open' | 'resolved';

/**
 * Admin > Concerns, the app's inbox (GET /api/admin/concerns, the web's ConcernInbox): those waiting for an answer with
 * how long they have waited, and the answered ones. New ones (this admin hasn't opened them) are lit. Press one to read
 * and answer.
 */
export function ConcernsTab() {
  const [status, setStatus] = useState<Folder>('open');
  const [page, setPage] = useState<ConcernPage | null>(null);
  const [extra, setExtra] = useState<ConcernRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const latest = useRef<Folder>('open');

  const load = useCallback(
    (folder: Folder) =>
      api<ConcernPage>(`/admin/concerns${folder === 'resolved' ? '?status=resolved' : ''}`).then(
        (next) => {
          // The waiting ones are also the tab's count.
          if (folder === 'open') concernsStore.set(next);
          if (folder !== latest.current) return;
          setPage(next);
          setExtra([]);
          setError(null);
        },
        (failure) => folder === latest.current && setError(errorMessage(failure)),
      ),
    [],
  );

  // On focus, every 15 s while open and in the foreground (not while older pages are loaded below), and at once when a
  // report push arrives (admin-reports.ts).
  const live = useLiveRefresh(
    useCallback(() => load(status), [load, status]),
    { skipTicks: useCallback(() => extra.length > 0, [extra.length]) },
  );
  useReportArrivals(useCallback(() => load(status), [load, status]));

  const rows = [...(page?.data ?? []), ...extra];
  const current = (page?.meta.current_page ?? 1) + Math.ceil(extra.length / 20);

  const more = async () => {
    setLoadingMore(true);
    try {
      const next = await api<ConcernPage>(`/admin/concerns?page=${current + 1}${status === 'resolved' ? '&status=resolved' : ''}`);
      setExtra((list) => [...list, ...next.data]);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <Screen onRefresh={live.refresh} refreshing={live.refreshing}>
      <Title>Concerns</Title>
      <Sides
        value={status}
        onChange={(folder) => {
          if (folder === status) return;
          latest.current = folder;
          setStatus(folder);
          setPage(null);
          setExtra([]);
          setError(null);
          load(folder);
        }}
        items={[
          { value: 'open', title: `Waiting${page ? ` ${page.meta.open_count}` : ''}` },
          { value: 'resolved', title: `Answered${page ? ` ${page.meta.resolved_count}` : ''}` },
        ]}
      />
      {error && <Notice tone="error">{error}</Notice>}
      {!page && !error && <ActivityIndicator color={colors.primary} />}
      {page && rows.length === 0 && <Body muted>{status === 'open' ? 'No one is waiting for an answer.' : 'Concerns you mark as done are kept here.'}</Body>}
      {rows.length > 0 && (
        <Paper>
          {rows.map((row, index) => (
            <ConcernItem key={row.id} row={row} first={index === 0} />
          ))}
        </Paper>
      )}
      {page && current < page.meta.last_page && <Button title="Show older" variant="quiet" loading={loadingMore} loadingTitle="Loading…" onPress={more} />}
    </Screen>
  );
}

function ConcernItem({ row, first }: { row: ConcernRow; first: boolean }) {
  const sender = row.sender ?? 'Visitor';
  const when = row.status === 'open' ? waited(row.sent_at) : campusDateTime(row.resolved_at).split(',')[0];
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/admin/concern', params: { id: String(row.id) } })}
      accessibilityRole="button"
      accessibilityLabel={`${row.unread ? 'New. ' : ''}${sender}, ${row.topic_label}, ${when}. ${row.message}`}
      style={({ pressed }) => [styles.item, !first && styles.line, row.unread && styles.lit, pressed && styles.pressed]}>
      <Face letters={lettersOf(sender)} role={row.sender ? 'student' : 'guest'} />
      <View style={styles.words}>
        <View style={styles.between}>
          <Text style={[type.row, styles.flex]} numberOfLines={1}>
            {sender}
          </Text>
          <Text style={styles.when}>{when}</Text>
        </View>
        <Text style={styles.message} numberOfLines={2}>
          {row.message}
        </Text>
        <View style={styles.tags}>
          <Tag title={row.topic_short} tone="plain" />
          {row.unread && <Tag title="New" />}
          {row.status === 'open' && row.reply_count > 0 && <Text style={type.small}>You answered, still open</Text>}
        </View>
      </View>
    </Pressable>
  );
}

const READY = ['We fixed it, please check.', 'We are looking at it.', 'Thank you for telling us.'];

/** One concern: who it is from, the talk, ready answers, and the box to write in. */
export function ConcernScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [concern, setConcern] = useState<ConcernConversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [resolve, setResolve] = useState(true);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'reply' | 'status' | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const toast = useToast();

  // Opening it marks it read for this admin, so the badge goes down. Live like the list: another admin's reply or "done"
  // shows without leaving; the answer being written is kept (its own state).
  const live = useLiveRefresh(
    useCallback(
      () =>
        api<{ data: ConcernConversation }>(`/admin/concerns/${id}`).then(
          (result) => {
            setConcern(result.data);
            setError(null);
            concernsStore.load(true);
          },
          (failure) => setError(errorMessage(failure)),
        ),
      [id],
    ),
  );

  const send = async () => {
    setBusy('reply');
    setReplyError(null);
    try {
      const result = await api<{ message: string; data: ConcernConversation }>(`/admin/concerns/${id}/replies`, { method: 'POST', body: { message: reply, resolve } });
      setConcern(result.data);
      toast(result.message);
      setReply('');
      concernsStore.load(true);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100);
    } catch (failure) {
      setReplyError(failure instanceof ApiError ? (failure.field('message') ?? failure.message) : errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const toggle = async () => {
    if (!concern) return;
    setBusy('status');
    try {
      const result = await api<{ message: string; data: ConcernConversation }>(`/admin/concerns/${id}/${concern.status === 'open' ? 'resolve' : 'reopen'}`, { method: 'PATCH' });
      setConcern(result.data);
      toast(result.message);
      concernsStore.load(true);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  if (!concern) {
    return <Screen title="Concern">{error ? <Notice tone="error">{error}</Notice> : <ActivityIndicator color={colors.primary} />}</Screen>;
  }

  const sender = concern.sender ?? 'Visitor';
  const account = concern.account;
  const waiting = concern.status === 'open';

  return (
    <Screen
      title="Concern"
      scrollRef={scroll}
      onRefresh={live.refresh}
      refreshing={live.refreshing}
      action={
        <View style={styles.action}>
          <Button title={waiting ? 'Mark as done' : 'Open again'} variant="link" disabled={busy !== null} onPress={toggle} />
        </View>
      }
      foot={
        <View style={styles.foot}>
          <ChipSlide>
            {READY.map((text) => (
              <Chip key={text} title={text.replace(/\.$/, '')} label={`Use the answer: ${text}`} onPress={() => setReply(text)} />
            ))}
          </ChipSlide>
          {replyError && <Notice tone="error">{replyError}</Notice>}
          <WriteBar value={reply} onChange={setReply} onSend={send} placeholder="Write your answer" label="Your answer" busy={busy === 'reply'} maxLength={5000} />
          {waiting && (
            <Checkbox checked={resolve} onChange={setResolve}>
              This answers it, mark it as done
            </Checkbox>
          )}
        </View>
      }>
      {error && <Notice tone="error">{error}</Notice>}
      <Paper>
        <Row
          first
          icon={<Face letters={lettersOf(sender)} role={account ? faceRole(account.role) : 'guest'} />}
          title={sender}
          detail={account ? [account.role, account.school_id, account.college].filter(Boolean).join(', ') : concern.email}
          onPress={account ? () => router.push({ pathname: '/admin/account-view', params: { id: String(account.id) } }) : undefined}
        />
      </Paper>
      <View style={styles.between}>
        <View style={styles.tags}>
          <Tag title={concern.topic_label} tone="plain" />
          {!waiting && <Tag title="Done" tone="green" />}
        </View>
        <Text style={styles.when}>{campusDateTime(concern.sent_at)}</Text>
      </View>
      <View style={styles.talk}>
        <Say>{concern.message}</Say>
        {concern.replies.map((item) => (
          <View key={item.id} style={styles.answer}>
            <Say me>{item.message}</Say>
            <Text style={[type.small, styles.by]}>
              {item.by ?? 'An administrator'}, {campusDateTime(item.sent_at)}
            </Text>
          </View>
        ))}
      </View>
      <Text style={type.small}>{account ? `Your answer is emailed to ${concern.email}, and shows in their portal.` : `Your answer is emailed to ${concern.email}.`}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  item: { flexDirection: 'row', gap: 12, paddingHorizontal: space.md, paddingVertical: 14 },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  lit: { backgroundColor: colors.lit },
  pressed: { backgroundColor: colors.tint },
  words: { flex: 1, minWidth: 0, gap: 4 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  when: { ...type.small, fontVariant: ['tabular-nums'] },
  message: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text },
  tags: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  action: { paddingRight: 12 },
  foot: { flex: 1, gap: 8 },
  talk: { gap: 12 },
  answer: { gap: 4 },
  by: { textAlign: 'right' },
});
