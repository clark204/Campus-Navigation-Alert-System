import { router } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PRIVACY_URL } from '@/lib/config';
import { voice } from '@/lib/navigation/voice';
import { bellStore, placesStore, useResource } from '@/lib/portal-data';
import { fullName, isAdmin, ROLE_LABELS } from '@/lib/roles';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';
import { colors, space, type } from '@/theme';
import { GoogleAccountRow } from './google-account-card';
import { Icon } from './icon';
import { Count, Group, IdCard, Paper, Row, SwitchRow } from './pieces';
import { PushCard } from './push-card';
import { OfflinePhotos } from './street-view/offline-photos-card';
import { Button, Screen, Title } from './ui';
import { openWebsite } from './web-links';

/** Under the name on the school ID card: "Student, BSIT", "Faculty, College of Arts". */
export const idLine = (user: User) => [ROLE_LABELS[user.role], user.program?.code ?? user.college?.name].filter(Boolean).join(', ');

/**
 * The Account tab (portal) and the admin's own account: the school ID card, then the settings, each saying how it is
 * set now. `page`: opened from the admin's settings instead of a tab.
 */
export function AccountScreen({ page }: { page?: boolean } = {}) {
  const { user, setVerifyLater } = useSession();
  if (!user) return null;
  const area = isAdmin(user) ? '/admin' : '/portal';

  return (
    <Screen title={page ? 'My account' : undefined}>
      {!page && <Title>Account</Title>}
      <View style={styles.card}>
        <IdCard name={fullName(user)} number={user.school_id} line={idLine(user)} />
        {user.program && user.college ? (
          <Text style={[type.small, styles.college]}>
            {user.program.name}, {user.college.name}
          </Text>
        ) : null}
      </View>

      <Group title="On this phone">
        <Paper>
          <PushCard first />
          <VoiceRow />
          {/* Signed-in students, faculty and staff: admins manage the photos on the website. */}
          {!isAdmin(user) && <OfflinePhotos />}
        </Paper>
      </Group>

      <Group title="Sign in">
        <Paper>
          {!user.email_verified && <Row first lit icon="mail" title="Verify your email" detail="Type the code we sent to it" onPress={() => setVerifyLater(false)} />}
          <Row first={user.email_verified} icon="mail" title="Email" detail={user.email} onPress={() => router.push(`${area}/change-email`)} />
          <Row icon="lock" title="Password" detail="Change it any time" onPress={() => router.push(`${area}/change-password`)} />
          <GoogleAccountRow />
        </Paper>
      </Group>

      <Paper>
        {!isAdmin(user) && <PortalRows user={user} />}
        <Row
          first={isAdmin(user)}
          icon="file"
          title="Privacy notice"
          detail="What we keep, and for how long"
          role="link"
          hint="Opens the TCC NAV website"
          end={<Icon name="external" size={20} color={colors.faint} strokeWidth={2} />}
          onPress={() => openWebsite(PRIVACY_URL)}
        />
      </Paper>

      <SignOutButton />
    </Screen>
  );
}

function PortalRows({ user }: { user: User }) {
  const saved = useResource(placesStore).data?.saved.length ?? 0;
  const unread = useResource(bellStore).data?.unread_count ?? 0;
  return (
    <>
      {user.can_send_alerts && <Row first icon="megaphone" title="Send an alert" detail="Warn the campus, or end the active alert" lines={0} onPress={() => router.push('/portal/alerts')} />}
      <Row
        first={!user.can_send_alerts}
        icon="star"
        title="Saved places"
        detail={saved === 0 ? 'None yet' : `${saved} ${saved === 1 ? 'place' : 'places'}`}
        onPress={() => router.push('/portal/saved-places')}
      />
      <Row
        icon="chat"
        title="Help & contact"
        detail={unread > 0 ? 'The administrator replied' : 'Ask the administrator a question'}
        end={unread > 0 ? <Count value={unread} /> : undefined}
        onPress={() => router.push('/portal/help')}
      />
    </>
  );
}

/** Sign out (Account, and the admin's settings), with the note about alerts. */
export function SignOutButton() {
  const { signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);
  return (
    <View style={styles.out}>
      <Button
        title="Sign out"
        icon="logout"
        variant="quiet"
        loading={signingOut}
        loadingTitle="Signing out…"
        onPress={async () => {
          setSigningOut(true);
          await signOut();
        }}
      />
      <Text style={[type.small, styles.center]}>This phone keeps getting emergency alerts after you sign out.</Text>
    </View>
  );
}

/** Spoken turns while walking. Off at first; muting a walk is for that walk only. */
function VoiceRow() {
  const enabled = useSyncExternalStore(
    (listener) => voice.subscribe(listener),
    () => voice.enabled,
  );
  return <SwitchRow title="Spoken directions" detail={enabled ? 'On. You can still mute a walk.' : 'Off'} value={enabled} onChange={(value) => voice.setEnabled(value)} />;
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  college: { paddingHorizontal: 4 },
  out: { gap: space.sm },
  center: { textAlign: 'center' },
});
