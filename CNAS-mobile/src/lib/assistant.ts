import type { Alert } from './types';

// "Ask TCC NAV" (CNAS-web docs/assistant.md): the shapes of GET/POST /api/assistant and the rules of the Ask tab
// that don't touch the screen.

export type AssistantTurn = { role: 'user' | 'assistant'; content: string };

export type AssistantAction =
  | { type: 'route'; label: string; room: string; name: string }
  | { type: 'page'; label: string; page: 'help' | 'schedule' | 'map' | 'settings' }
  | { type: 'call'; label: string; tel: string };

export type AssistantClass = { subject: string; section: string | null; when: string; day: string; time: string; room: string; location: string | null };
export type AssistantContact = { name: string; phone: string; tel: string; note: string | null };
export type AssistantDraft = { topic: string; topic_label: string; topics: { value: string; label: string }[]; place: string | null; message: string };

export type AssistantCard =
  | { type: 'alert'; alert: Alert }
  | { type: 'class'; class: AssistantClass }
  | { type: 'contacts'; contacts: AssistantContact[] }
  | { type: 'concern_draft'; draft: AssistantDraft };

export type AssistantAnswer = { reply: string; intent: string; actions: AssistantAction[]; cards: AssistantCard[]; alert: Alert | null };

export type AssistantState = { suggestions: string[]; history: AssistantTurn[]; alert: Alert | null; max_length: number };

/** The same chips as the website, for when the state can't be loaded. */
export const DEFAULT_SUGGESTIONS = ['Where’s my next class?', 'Where is the Registrar?', 'Is there an alert?', 'Report a problem'];

/** Show the character counter this close to the limit (like the website). */
export const COUNTER_FROM = 100;

export const counterText = (length: number, max: number) => (max - length <= COUNTER_FROM ? `${max - length} left` : '');

/**
 * Where a page button goes in the app. Settings live in the Account tab; the schedule screen serves My schedule and
 * My classes.
 */
export const PAGE_ROUTES = {
  help: '/portal/help',
  schedule: '/portal/schedule',
  map: '/portal/map',
  settings: '/portal/account',
} as const;

/** Only real tel: links are ever opened. */
export const isCallable = (tel: string) => tel.startsWith('tel:');

/** The server's words when the gateway is down (api() replaces any 5xx text with its own generic line). */
export const UNAVAILABLE_MESSAGE = 'Ask TCC NAV can’t answer right now. Please try again in a moment, or use Help & contact.';

/**
 * Whether "Try again" makes sense after this error: not after the daily limit ("…try again tomorrow…"), a question
 * that is too long, or a signed-out session.
 */
export function canRetry(status: number, message: string): boolean {
  if (status === 422 || status === 401 || status === 403) return false;
  if (status === 429) return !/tomorrow/i.test(message);
  return true;
}
