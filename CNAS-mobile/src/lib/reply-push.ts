import type * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { bellStore } from './portal-data';

// "The administrator replied to your message" (CNAS-web SendConcernReplyPush, channel "messages"): `data.screen` is
// "help" with the concern_id. When one arrives the bell catches up; tapping it opens Help & contact at that message.

/** The concern a reply push is about, or null (an alert, a report, or something else). */
export function replyConcernOf(notification: Notifications.Notification): number | null {
  const data = notification.request.content.data ?? {};
  const id = Number(data.concern_id);
  return data.screen === 'help' && Number.isFinite(id) && id > 0 ? id : null;
}

/** A reply push arrived while the app is open: the bell's count catches up now, not at the next poll. */
export function replyArrived() {
  bellStore.load(true);
}

// A tapped reply waits here until the portal is on screen (the app may be starting, behind the intro).
let pending: number | null = null;
const openListeners = new Set<() => void>();

export function openReply(concernId: number) {
  pending = concernId;
  openListeners.forEach((listener) => listener());
}

/** In the portal: open a tapped reply's Help & contact now, or as soon as it is tapped. */
export function useOpenReplies() {
  useEffect(() => {
    const go = () => {
      const concern = pending;
      if (concern === null) return;
      pending = null;
      router.push({ pathname: '/portal/help', params: { concern: String(concern) } });
    };
    go();
    openListeners.add(go);
    return () => {
      openListeners.delete(go);
    };
  }, []);
}
