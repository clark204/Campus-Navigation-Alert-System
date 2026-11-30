import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { KEYBOARD_BEHAVIOR } from '@/components/ui';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAlerts } from '@/lib/alerts';
import {
  canRetry,
  counterText,
  DEFAULT_SUGGESTIONS,
  isCallable,
  PAGE_ROUTES,
  UNAVAILABLE_MESSAGE,
  type AssistantAction,
  type AssistantAnswer,
  type AssistantCard,
  type AssistantDraft,
  type AssistantState,
} from '@/lib/assistant';
import { useToast } from '@/lib/toasts';
import type { Alert } from '@/lib/types';
import { colors, fonts, radius, space, type } from '@/theme';

type Item =
  | { id: number; kind: 'user'; text: string }
  | { id: number; kind: 'reply'; answer: Pick<AssistantAnswer, 'reply'> & Partial<AssistantAnswer> }
  | { id: number; kind: 'error'; text: string; retry: string | null };

let nextId = 1;

/**
 * The portal's Ask tab: "Ask TCC NAV" (CNAS-web docs/assistant.md), the same endpoint and answers as the website's
 * panel (GET/POST /api/assistant, DELETE /api/assistant/history). The conversation reads as a walking route: a gold
 * line with a waypoint for every answer. Nothing is sent except questions: a concern draft goes to POST /api/concerns
 * only after "Send to the administrator". While an alert is active its official card is pinned at the top.
 */
export function AskScreen() {
  const { banner } = useAlerts();
  const toast = useToast();
  const [state, setState] = useState<AssistantState | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [answerAlert, setAnswerAlert] = useState<Alert | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  const maxLength = state?.max_length ?? 500;
  const pinned = banner?.status === 'active' ? banner : answerAlert?.status === 'active' ? answerAlert : null;

  // State is only set when the answer comes (the effect runs it once, on open). Without it the chips still work.
  const fetchState = useCallback(
    () =>
      api<{ data: AssistantState }>('/assistant').then(
        ({ data }) => {
          setState(data);
          setAnswerAlert(data.alert);
          setItems(data.history.map((turn) => (turn.role === 'user' ? { id: nextId++, kind: 'user', text: turn.content } : { id: nextId++, kind: 'reply', answer: { reply: turn.content } })));
          setLoading(false);
        },
        () => setLoading(false),
      ),
    [],
  );

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  const toEnd = () => requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));

  const ask = async (text: string, resend = false) => {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setInput('');
    if (!resend) setItems((current) => [...current, { id: nextId++, kind: 'user', text: message }]);
    toEnd();
    try {
      const { data } = await api<{ data: AssistantAnswer }>('/assistant/messages', { method: 'POST', body: { message }, timeoutMs: 60000 });
      setItems((current) => [...current, { id: nextId++, kind: 'reply', answer: data }]);
      setAnswerAlert(data.alert);
    } catch (failure) {
      const status = failure instanceof ApiError ? failure.status : 0;
      const text = status >= 500 ? UNAVAILABLE_MESSAGE : errorMessage(failure);
      setItems((current) => [...current, { id: nextId++, kind: 'error', text, retry: canRetry(status, text) ? message : null }]);
    } finally {
      setBusy(false);
      toEnd();
    }
  };

  const retry = (item: Item & { kind: 'error' }) => {
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    if (item.retry) ask(item.retry, true);
  };

  const clear = async () => {
    try {
      await api('/assistant/history', { method: 'DELETE' });
      setItems([]);
    } catch (failure) {
      toast(errorMessage(failure), 'warning');
    }
  };

  const suggestions = state?.suggestions ?? DEFAULT_SUGGESTIONS;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <View style={styles.mark}>
          <Icon name="ask" size={22} color={colors.primary} strokeWidth={2.1} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.headerTitle} accessibilityRole="header">
            Ask TCC NAV
          </Text>
          <Text style={styles.headerSub}>Classes, places, alerts and the app</Text>
        </View>
        {items.length > 0 && (
          <Pressable onPress={clear} accessibilityRole="button" accessibilityLabel="Clear the conversation" hitSlop={8} style={({ pressed }) => [styles.clear, pressed && styles.clearPressed]}>
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        )}
      </View>

      {pinned && (
        <View style={styles.pinned}>
          <AlertCard alert={pinned} compact />
        </View>
      )}

      <KeyboardAvoidingView style={styles.flex} behavior={KEYBOARD_BEHAVIOR}>
        <ScrollView ref={scroll} style={styles.flex} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
          {loading && items.length === 0 ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: space.lg }} />
          ) : items.length === 0 ? (
            <View style={styles.intro}>
              <Text style={type.small}>Ask about your next class, where a place is, alerts, or how to use TCC NAV. Answers come from TCC NAV’s own data.</Text>
              <View style={styles.chips}>
                {suggestions.map((text) => (
                  <Pressable key={text} onPress={() => ask(text)} accessibilityRole="button" style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}>
                    <Text style={styles.chipText}>{text}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View>
              <View style={styles.routeLine} />
              {items.map((item) =>
                item.kind === 'user' ? (
                  <View key={item.id} style={styles.userRow}>
                    <Text style={styles.userBubble}>{item.text}</Text>
                  </View>
                ) : item.kind === 'reply' ? (
                  <Waypoint key={item.id}>
                    <Text style={styles.reply}>{item.answer.reply}</Text>
                    {(item.answer.cards ?? []).map((card, index) => (
                      <CardView key={index} card={card} />
                    ))}
                    <Actions actions={item.answer.actions ?? []} />
                  </Waypoint>
                ) : (
                  <Waypoint key={item.id} error>
                    <Text style={styles.errorText} accessibilityLiveRegion="polite">
                      {item.text}
                    </Text>
                    {item.retry && <SmallButton title="Try again" onPress={() => retry(item)} />}
                  </Waypoint>
                ),
              )}
              {busy && (
                <Waypoint>
                  <Typing />
                </Waypoint>
              )}
            </View>
          )}
        </ScrollView>

        <View style={styles.composer}>
          <View style={styles.inputRow}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ask about TCC or the app…"
              placeholderTextColor="#9AA0A6"
              accessibilityLabel="Your question"
              multiline
              maxLength={maxLength}
              style={styles.input}
              submitBehavior="blurAndSubmit"
              returnKeyType="send"
              onSubmitEditing={() => ask(input)}
            />
            <Pressable
              onPress={() => ask(input)}
              disabled={busy || input.trim() === ''}
              accessibilityRole="button"
              accessibilityLabel="Send question"
              accessibilityState={{ disabled: busy || input.trim() === '', busy }}
              style={({ pressed }) => [styles.send, (busy || input.trim() === '') && styles.sendOff, pressed && styles.sendPressed]}>
              <Icon name="send" size={20} color={busy || input.trim() === '' ? colors.muted : colors.primary} strokeWidth={2.2} />
            </Pressable>
          </View>
          <View style={styles.footRow}>
            <Text style={styles.privacy}>Your question goes to an AI service to be answered. TCC NAV doesn’t store it.</Text>
            <Text style={styles.counter}>{counterText(input.length, maxLength)}</Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Waypoint({ children, error }: { children: ReactNode; error?: boolean }) {
  return (
    <View style={styles.waypoint}>
      <View style={[styles.dot, error && styles.dotError]} />
      <View style={styles.waypointBody}>{children}</View>
    </View>
  );
}

/** Three dots stepping like footsteps; still when the phone asks for less motion. */
function Typing() {
  const [step] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced) return;
      loop = Animated.loop(Animated.timing(step, { toValue: 3, duration: 1100, useNativeDriver: true }));
      loop.start();
    });
    return () => loop?.stop();
  }, [step]);
  return (
    <View style={styles.typing} accessible accessibilityLabel="TCC NAV is typing">
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={[
            styles.typingDot,
            {
              opacity: step.interpolate({ inputRange: [0, i, i + 0.5, i + 1, 3], outputRange: [0.45, 0.45, 1, 0.45, 0.45], extrapolate: 'clamp' }),
              transform: [{ translateY: step.interpolate({ inputRange: [0, i, i + 0.5, i + 1, 3], outputRange: [0, 0, -3, 0, 0], extrapolate: 'clamp' }) }],
            },
          ]}
        />
      ))}
    </View>
  );
}

function CardView({ card }: { card: AssistantCard }) {
  switch (card.type) {
    case 'alert':
      return <AlertCard alert={card.alert} />;
    case 'class':
      return (
        <View style={styles.card}>
          <Text style={styles.cardKicker}>{`${card.class.when === 'Now' ? 'Happening now' : card.class.when} · ${card.class.time}`}</Text>
          <Text style={styles.cardTitle}>{card.class.section ? `${card.class.subject} · ${card.class.section}` : card.class.subject}</Text>
          <Text style={type.small}>{card.class.location ? `${card.class.room} — ${card.class.location}` : card.class.room}</Text>
        </View>
      );
    case 'contacts':
      return (
        <View style={[styles.card, styles.cardList]}>
          {card.contacts.map((contact, index) => (
            <Pressable
              key={contact.tel + index}
              onPress={() => isCallable(contact.tel) && Linking.openURL(contact.tel)}
              accessibilityRole="link"
              accessibilityLabel={`Call ${contact.name}, ${contact.phone}`}
              style={({ pressed }) => [styles.contact, index > 0 && styles.contactDivider, pressed && styles.chipPressed]}>
              <View style={styles.callIcon}>
                <Icon name="phone" size={18} color={colors.alarm} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>{contact.name}</Text>
                <Text style={type.small}>{contact.note ? `${contact.phone} · ${contact.note}` : contact.phone}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      );
    case 'concern_draft':
      return <DraftCard draft={card.draft} />;
    default:
      return null;
  }
}

const SEVERITY_COLOR: Record<string, string> = { emergency: colors.alarm, warning: colors.warning, advisory: colors.primary };

/** The alert exactly as the administrator wrote it. Compact (pinned): the full message folds open. */
function AlertCard({ alert, compact }: { alert: Alert; compact?: boolean }) {
  const [open, setOpen] = useState(!compact);
  const tone = SEVERITY_COLOR[alert.severity] ?? colors.primary;
  const rest = [alert.message, alert.instructions, alert.status !== 'active' ? alert.resolved_message : null].filter((text): text is string => !!text);
  return (
    <View style={[styles.card, styles.alertCard, { borderColor: tone }]}>
      <View style={[styles.alertStrip, { backgroundColor: tone }]} />
      <View style={styles.alertBody}>
        <View style={styles.alertChips}>
          <Text style={[styles.alertChip, { backgroundColor: tone }]}>{alert.severity_label}</Text>
          {alert.is_drill && <Text style={[styles.alertChip, styles.drillChip]}>Drill</Text>}
          <Text style={styles.official}>Official alert from TCC</Text>
        </View>
        <Text style={styles.cardTitle}>{alert.title}</Text>
        {!!alert.what_to_do && <Text style={styles.whatToDo}>{alert.what_to_do}</Text>}
        {open && rest.map((text, index) => <Text key={index} style={styles.alertText}>{text}</Text>)}
        {compact && rest.length > 0 && (
          <Pressable onPress={() => setOpen((value) => !value)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.more}>{open ? 'Show less' : 'Read the full alert'}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** The concern, filled in but not sent: Send posts it to POST /api/concerns (the Help & contact endpoint). */
function DraftCard({ draft }: { draft: AssistantDraft }) {
  const toast = useToast();
  const [topic, setTopic] = useState(draft.topic);
  const [message, setMessage] = useState(draft.message);
  const [state, setState] = useState<'draft' | 'sending' | 'sent' | 'discarded'>('draft');
  const [sentText, setSentText] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (state === 'discarded') return <Text style={[type.small, styles.note]}>Draft discarded. Nothing was sent.</Text>;
  if (state === 'sent') {
    return (
      <View style={styles.sent}>
        <Icon name="check" size={18} color={colors.safe} strokeWidth={2.4} />
        <Text style={[styles.flex, styles.sentText]}>{sentText}</Text>
      </View>
    );
  }

  const send = async () => {
    setState('sending');
    setError(null);
    try {
      const result = await api<{ message: string }>('/concerns', { method: 'POST', body: { topic, message } });
      setSentText(result.message);
      setState('sent');
      toast(result.message);
    } catch (failure) {
      setError(failure instanceof ApiError ? (failure.field('message') ?? failure.field('topic') ?? failure.message) : errorMessage(failure));
      setState('draft');
    }
  };

  return (
    <View style={[styles.card, styles.draft]}>
      <Text style={styles.cardTitle}>Draft for the administrator</Text>
      <Text style={styles.fieldLabel}>About</Text>
      <View style={styles.topics}>
        {draft.topics.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => setTopic(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: topic === option.value }}
            style={[styles.topic, topic === option.value && styles.topicOn]}>
            <Text style={[styles.topicText, topic === option.value && styles.topicTextOn]}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.fieldLabel}>Message</Text>
      <TextInput value={message} onChangeText={setMessage} multiline maxLength={2000} accessibilityLabel="Message" style={styles.draftInput} />
      {error && <Text style={styles.errorText}>{error}</Text>}
      <View style={styles.draftButtons}>
        <Pressable
          onPress={send}
          disabled={state === 'sending'}
          accessibilityRole="button"
          accessibilityState={{ busy: state === 'sending' }}
          style={({ pressed }) => [styles.sendDraft, pressed && styles.sendDraftPressed, state === 'sending' && styles.sendOff]}>
          {state === 'sending' && <ActivityIndicator color={colors.white} size="small" />}
          <Text style={styles.sendDraftText}>Send to the administrator</Text>
        </Pressable>
        <SmallButton title="Discard" onPress={() => setState('discarded')} />
      </View>
      <Text style={styles.note}>Nothing is sent until you tap Send. The reply goes to your account email.</Text>
    </View>
  );
}

const ACTION_ICONS: Record<AssistantAction['type'], IconName> = { route: 'walk', page: 'chevron', call: 'phone' };

function Actions({ actions }: { actions: AssistantAction[] }) {
  if (actions.length === 0) return null;
  const run = (action: AssistantAction) => {
    if (action.type === 'route') router.push({ pathname: '/navigate', params: { to: action.room } });
    else if (action.type === 'page') router.push(PAGE_ROUTES[action.page] ?? PAGE_ROUTES.help);
    else if (isCallable(action.tel)) Linking.openURL(action.tel);
  };
  return (
    <View style={styles.actions}>
      {actions.map((action, index) => (
        <Pressable
          key={`${action.type}-${index}`}
          onPress={() => run(action)}
          accessibilityRole={action.type === 'route' ? 'button' : 'link'}
          style={({ pressed }) => [styles.action, action.type === 'route' && styles.actionRoute, pressed && styles.actionPressed]}>
          <Icon name={ACTION_ICONS[action.type]} size={18} color={colors.primary} strokeWidth={2.2} />
          <Text style={styles.actionText}>{action.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function SmallButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.small, pressed && styles.chipPressed]}>
      <Text style={styles.smallText}>{title}</Text>
    </Pressable>
  );
}

const LINE_X = 11;

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.primary, paddingHorizontal: space.md, paddingVertical: 12 },
  mark: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 25, color: colors.white },
  headerSub: { fontFamily: fonts.regular, fontSize: 13, color: 'rgba(255,255,255,0.75)' },
  clear: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.sm },
  clearPressed: { backgroundColor: 'rgba(255,255,255,0.12)' },
  clearText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.white },
  pinned: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, padding: space.md, paddingTop: 12 },
  thread: { padding: space.md, paddingBottom: space.lg, flexGrow: 1 },
  intro: { gap: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(197,155,39,0.6)', backgroundColor: colors.surface },
  chipPressed: { backgroundColor: '#F3EEE8' },
  chipText: { fontFamily: fonts.medium, fontSize: 15, color: colors.primary },
  routeLine: { position: 'absolute', left: LINE_X, top: 4, bottom: 8, width: 2, backgroundColor: 'rgba(197,155,39,0.35)' },
  userRow: { alignItems: 'flex-end', marginBottom: 14 },
  userBubble: { maxWidth: '85%', backgroundColor: colors.primary, color: colors.white, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, borderBottomRightRadius: 6, overflow: 'hidden' },
  waypoint: { flexDirection: 'row', marginBottom: 16 },
  dot: { position: 'absolute', left: LINE_X - 6, top: 4, width: 14, height: 14, borderRadius: 7, backgroundColor: colors.secondary, borderWidth: 3, borderColor: colors.bg },
  dotError: { backgroundColor: colors.alarm },
  waypointBody: { flex: 1, marginLeft: 30, gap: 10 },
  reply: { ...type.body, fontSize: 16, lineHeight: 24 },
  errorText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.alarm },
  typing: { flexDirection: 'row', alignSelf: 'flex-start', gap: 5, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.secondary },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 3 },
  cardList: { padding: 0, overflow: 'hidden', gap: 0 },
  cardKicker: { fontFamily: fonts.semibold, fontSize: 13, color: '#8A6A12' },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  contact: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, minHeight: 56, paddingVertical: 8 },
  contactDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  callIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(179,18,27,0.1)', alignItems: 'center', justifyContent: 'center' },
  alertCard: { padding: 0, overflow: 'hidden', gap: 0 },
  alertStrip: { height: 4 },
  alertBody: { padding: 12, gap: 6 },
  alertChips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  alertChip: { fontFamily: fonts.semibold, fontSize: 12, color: colors.white, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  drillChip: { backgroundColor: colors.bg, color: colors.text, borderWidth: 1, borderColor: colors.border },
  official: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  whatToDo: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.text, backgroundColor: colors.bg, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 6, overflow: 'hidden' },
  alertText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text },
  more: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary, paddingVertical: 4 },
  draft: { borderColor: 'rgba(197,155,39,0.6)', gap: 8 },
  fieldLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  topic: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  topicOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  topicText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  topicTextOn: { color: colors.white },
  draftInput: { minHeight: 100, textAlignVertical: 'top', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 10, fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text },
  draftButtons: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  sendDraft: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16, borderRadius: radius.sm, backgroundColor: colors.primary },
  sendDraftPressed: { backgroundColor: colors.primaryHover },
  sendDraftText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.white },
  note: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.muted },
  sent: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: colors.safeTint, borderRadius: radius.md, padding: 12 },
  sentText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.safe },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  actionRoute: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  actionPressed: { opacity: 0.8 },
  actionText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
  small: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignSelf: 'flex-start' },
  smallText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  composer: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, borderRadius: radius.md, paddingLeft: 12, paddingRight: 6, paddingVertical: 6 },
  input: { flex: 1, maxHeight: 120, minHeight: 36, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.text, paddingVertical: 6 },
  send: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  sendOff: { backgroundColor: colors.border, opacity: 0.9 },
  sendPressed: { opacity: 0.8 },
  footRow: { flexDirection: 'row', gap: 12, marginTop: 6, paddingHorizontal: 4 },
  privacy: { flex: 1, fontFamily: fonts.regular, fontSize: 11, lineHeight: 15, color: colors.muted },
  counter: { fontFamily: fonts.medium, fontSize: 11, color: colors.muted },
});
