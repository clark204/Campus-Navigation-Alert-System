// Which alert shows what, ported from CNAS-web (resources/js/alerts/takeover-state.js and banner-state.js) so the
// app and the site behave the same (docs/alerts.md):
// - advisory: a yellow toast that closes by itself (the web: a yellow banner)
// - warning: an orange popup with a chime, until OK (the web: banner and popup)
// - emergency: full-screen takeover with a looping alarm and vibration, then the red pill, and "I'm safe"
// - its end ("All clear" or "False alarm"): a green toast that closes by itself
// Each shows once per alert version on this phone. Every alert stays on the Alerts screen.
import type { Alert } from './types';

export const SEEN_LIMIT = 20;

/** What this phone remembers as "already shown": the alert's version (id + status + last change). */
export const seenKey = (alert: Alert) => alert.version;

export const isEmergency = (alert: Alert | null) => alert?.severity === 'emergency';

export const shouldTakeOver = (alert: Alert | null, seen: string[]) =>
  alert !== null && alert.status === 'active' && alert.severity === 'emergency' && !seen.includes(seenKey(alert));

/** A warning is a popup, not a toast: it waits for OK. */
export const isWarning = (alert: Alert | null) => alert?.status === 'active' && alert.severity === 'warning';

/** A toast or the warning's popup for anything but an active emergency (that has the takeover and the pill), once per version. */
export const shouldToast = (alert: Alert | null, seen: string[]) =>
  alert !== null && !(alert.status === 'active' && alert.severity === 'emergency') && !seen.includes(seenKey(alert));

/** The red pill at the top: an active emergency whose takeover is closed. Gone once it ends. */
export const showsPill = (alert: Alert | null) => alert?.status === 'active' && alert.severity === 'emergency';

/** What it is, in a word or two: "Emergency", "Warning", "Drill"; once over "All clear", "False alarm" or "Drill over". */
export function alertKind(alert: Alert): string {
  if (alert.status === 'resolved') return alert.is_drill ? 'Drill over' : (alert.resolution_label ?? 'All clear');
  return alert.is_drill ? 'Drill' : alert.severity_label;
}

/** "10:54 AM", campus time. */
export const alertTime = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });

/** Where and when: "Building 04, sent 10:54 AM". */
export const alertPlace = (alert: Alert) => `${alert.location ? `${alert.location}, sent` : 'Sent'} ${alertTime(alert.sent_at)}`;

/** "Show route to safety", as on the web (banner-state.js): an emergency, or a warning with a place. */
export const showsRouteToSafety = (alert: Alert | null) =>
  alert?.status === 'active' && (alert.severity === 'emergency' || (alert.severity === 'warning' && alert.has_location));

/** "I'm safe" is only asked during an active emergency (the server refuses other levels). */
export const showsSafeButton = (alert: Alert | null) => alert?.status === 'active' && alert.severity === 'emergency';

/**
 * The alert the banner shows, or null. An active alert always shows. A resolved one ("All clear" or "False alarm")
 * shows until its banner_expires_at, unless this phone closed it.
 */
export function bannerAlert(alert: Alert | null, dismissedIds: number[], now = Date.now()): Alert | null {
  if (!alert) return null;
  if (alert.status === 'active') return alert;
  if (dismissedIds.includes(alert.id)) return null;
  return alert.banner_expires_at && Date.parse(alert.banner_expires_at) <= now ? null : alert;
}

/** Milliseconds until a resolved alert's green banner expires, or null when it isn't on a timer. */
export function msUntilExpiry(alert: Alert | null, now = Date.now()): number | null {
  return alert?.status === 'resolved' && alert.banner_expires_at ? Math.max(0, Date.parse(alert.banner_expires_at) - now) : null;
}

export const remember = <T,>(list: T[], item: T, limit = SEEN_LIMIT): T[] => [item, ...list.filter((x) => x !== item)].slice(0, limit);
