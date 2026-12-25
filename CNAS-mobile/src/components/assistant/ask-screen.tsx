import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Linking, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { alertIcon, type IconName } from '@/components/icon';
import { Chip, Chips, GoButton, Kind, Paper, Row } from '@/components/pieces';
import { RouteTalk, Say, Stop, WriteBar } from '@/components/talk';
import { Button, Field, Notice, Screen, Title } from '@/components/ui';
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
import { useSession } from '@/lib/session';
import { useToast } from '@/lib/toasts';
import type { Alert } from '@/lib/types';
import { colors, fonts, space, type } from '@/theme';

type Item =
  | { id: number; kind: 'user'; text: string }
  | { id: number; kind: 'reply'; answer: Pick<AssistantAnswer, 'reply'> & Partial<AssistantAnswer> }
  | { id: number; kind: 'error'; text: string; retry: string | null };

let nextId = 1;

/**
 * The portal's Ask tab: "Ask TCC NAV" (CNAS-web docs/assistant.md), the same endpoint and answers as the website's
 * panel (GET/POST /api/assistant, DELETE /api/assistant/history). The conversation reads as a walk: a
 * dotted walkway with a stop for every answer. Nothing is sent except questions: a concern draft goes to POST /api/concerns
 * only after "Send to the administrator". While an alert is active its official card is pinned at the top.
 */
export function AskScreen() {
  const { banner } = useAlerts();
  const { user } = useSession();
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
    <Screen
      scrollRef={scroll}
      top={
        pinned ? (
          <View style={styles.pinned}>
            <AlertCard alert={pinned} compact />
          </View>
        ) : undefined
      }
      foot={<WriteBar value={input} onChange={setInput} onSend={() => ask(input)} onFocus={toEnd} busy={busy} maxLength={maxLength} sendKey placeholder="Ask about TCC" label="Your question" />}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Title>Ask TCC NAV</Title>
        </View>
        {items.length > 0 && <Button title="Clear" variant="link" onPress={clear} />}
      </View>

      <RouteTalk>
        <Stop>
          <Say>Hello{user?.first_name ? ` ${user.first_name.trim()}` : ''}. Ask me about your classes, a place on campus, alerts, or how to use the app.</Say>
        </Stop>
        {loading && items.length === 0 && <ActivityIndicator color={colors.primary} style={styles.spinner} />}
        {items.map((item) =>
          item.kind === 'user' ? (
            <Say key={item.id} me>
              {item.text}
            </Say>
          ) : item.kind === 'reply' ? (
            <Stop key={item.id}>
              <Say>{item.answer.reply}</Say>
              {(item.answer.cards ?? []).map((card, index) => (
                <CardView key={index} card={card} />
              ))}
              <Actions actions={item.answer.actions ?? []} />
            </Stop>
          ) : (
            <Stop key={item.id} error>
              <Text style={styles.errorText} accessibilityLiveRegion="polite">
                {item.text}
              </Text>
              {item.retry && <Button title="Try again" variant="quiet" slim onPress={() => retry(item)} />}
            </Stop>
          ),
        )}
        {busy && (
          <Stop>
            <Typing />
          </Stop>
        )}
      </RouteTalk>

      <View style={styles.after}>
        {items.length === 0 && !loading && (
          <Chips>
            {suggestions.map((text) => (
              <Chip key={text} title={text} onPress={() => ask(text)} />
            ))}
          </Chips>
        )}
        <Text style={type.small}>{counterText(input.length, maxLength) || 'Your question goes to an AI service. TCC NAV does not keep it.'}</Text>
      </View>
    </Screen>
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
        <Paper>
          <Row
            first
            icon="pin"
            title={card.class.section ? `${card.class.subject}, ${card.class.section}` : card.class.subject}
            detail={[`${card.class.when}, ${card.class.time}`, card.class.location ? `${card.class.room}, ${card.class.location}` : card.class.room].join('\n')}
          />
        </Paper>
      );
    case 'contacts':
      return (
        <Paper>
          {card.contacts.map((contact, index) => (
            <Row
              key={contact.tel + index}
              first={index === 0}
              icon="phone"
              title={contact.name}
              detail={contact.note ? `${contact.phone}\n${contact.note}` : contact.phone}
              role="link"
              label={`Call ${contact.name}, ${contact.phone}`}
              onPress={() => {
                if (isCallable(contact.tel)) Linking.openURL(contact.tel);
              }}
            />
          ))}
        </Paper>
      );
    case 'concern_draft':
      return <DraftCard draft={card.draft} />;
    default:
      return null;
  }
}

/** The alert exactly as the administrator wrote it. Compact (pinned): the full message folds open. */
function AlertCard({ alert, compact }: { alert: Alert; compact?: boolean }) {
  const [open, setOpen] = useState(!compact);
  const rest = [alert.message, alert.instructions, alert.status !== 'active' ? alert.resolved_message : null].filter((text): text is string => !!text);
  return (
    <Paper pad style={styles.alert}>
      <View style={styles.alertHead}>
        <Kind icon={alertIcon(alert)} level={alert.is_drill ? 'drill' : alert.status === 'active' ? alert.severity : 'clear'} />
        <View style={styles.flex}>
          <Text style={type.row}>{alert.title}</Text>
          <Text style={type.small}>
            {alert.is_drill ? 'Drill. ' : ''}
            {alert.severity_label}, official alert from TCC
          </Text>
        </View>
      </View>
      {!!alert.what_to_do && <Text style={styles.whatToDo}>{alert.what_to_do}</Text>}
      {open && rest.map((text, index) => <Text key={index} style={type.body}>{text}</Text>)}
      {compact && rest.length > 0 && <Button title={open ? 'Show less' : 'Read the full alert'} variant="link" onPress={() => setOpen((value) => !value)} />}
    </Paper>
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

  if (state === 'discarded') return <Text style={type.small}>Draft discarded. Nothing was sent.</Text>;
  if (state === 'sent') return <Notice tone="success">{sentText}</Notice>;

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
    <Paper pad style={styles.draft}>
      <Text style={type.row}>Draft for the administrator</Text>
      <View accessibilityRole="radiogroup">
        <Chips>
          {draft.topics.map((option) => (
            <Chip key={option.value} title={option.label} role="radio" on={topic === option.value} onPress={() => setTopic(option.value)} />
          ))}
        </Chips>
      </View>
      <Field label="Message" value={message} onChangeText={setMessage} multiline maxLength={2000} autoCorrect error={error ?? undefined} />
      <Button title="Send to the administrator" loading={state === 'sending'} loadingTitle="Sending…" onPress={send} />
      <Button title="Discard" variant="link" center disabled={state === 'sending'} onPress={() => setState('discarded')} />
      <Text style={type.small}>Nothing is sent until you press Send. The answer goes to your account email.</Text>
    </Paper>
  );
}

const ACTION_ICONS: Record<Exclude<AssistantAction['type'], 'route'>, IconName> = { page: 'chevron', call: 'phone' };

function Actions({ actions }: { actions: AssistantAction[] }) {
  if (actions.length === 0) return null;
  const run = (action: AssistantAction) => {
    if (action.type === 'route') router.push({ pathname: '/navigate', params: { to: action.room } });
    else if (action.type === 'page') router.push(PAGE_ROUTES[action.page] ?? PAGE_ROUTES.help);
    else if (isCallable(action.tel)) Linking.openURL(action.tel);
  };
  return (
    <View style={styles.actions}>
      {actions.map((action, index) =>
        action.type === 'route' ? (
          <GoButton key={`route-${index}`} title={action.label} onPress={() => run(action)} />
        ) : (
          <Chip key={`${action.type}-${index}`} title={action.label} icon={ACTION_ICONS[action.type]} onPress={() => run(action)} />
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  spinner: { alignSelf: 'flex-start', marginVertical: space.sm },
  pinned: { paddingHorizontal: space.lg, paddingTop: 10 },
  after: { gap: 12, paddingLeft: 26 },
  errorText: { paddingTop: 10, fontFamily: fonts.medium, fontSize: 16, lineHeight: 23, color: colors.error },
  typing: { flexDirection: 'row', alignSelf: 'flex-start', gap: 5, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, borderBottomLeftRadius: 5, paddingHorizontal: 16, paddingVertical: 17 },
  typingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.secondary },
  alert: { gap: 10 },
  alertHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  whatToDo: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24, color: colors.text },
  draft: { gap: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
