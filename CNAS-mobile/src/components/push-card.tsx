import { useState } from 'react';

import { pushSupport } from '@/lib/push';
import { usePush } from '@/lib/push-context';
import { Paper, Row, SwitchRow, Toggle } from './pieces';

/**
 * Alerts on this phone. Not allowed (or never asked): "Turn on alerts", which asks again or opens the phone's settings.
 * Allowed: an on/off switch ("off" deletes the token on the server). `compact` (Welcome and Home) shows only "Turn on
 * alerts", in a card of its own; without it this is a row for the Account card.
 */
export function PushCard({ compact, first }: { compact?: boolean; first?: boolean }) {
  const { permission, off, turnOn, turnOff } = usePush();
  const [busy, setBusy] = useState(false);
  if (!permission || pushSupport() === 'web') return null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  if (permission.status !== 'granted') {
    const row = (
      <Row
        first={compact || first}
        lines={0}
        title="Emergency alerts"
        detail={permission.canAskAgain ? 'Off on this phone. Turn them on to be warned even when TCC NAV is closed.' : 'Notifications are off for TCC NAV. Turn them on in your phone’s settings.'}
        end={<Toggle value={false} onChange={() => run(turnOn)} disabled={busy} label="Turn on emergency alerts on this phone" />}
      />
    );
    return compact ? <Paper>{row}</Paper> : row;
  }

  if (compact) return null;

  return (
    <SwitchRow
      first={first}
      title="Emergency alerts"
      detail={off ? 'Off. You only see alerts while the app is open.' : 'On, even when the app is closed'}
      value={!off}
      disabled={busy}
      onChange={(value) => run(value ? turnOn : turnOff)}
    />
  );
}
