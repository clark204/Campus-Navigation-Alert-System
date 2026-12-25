import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CampusPicture } from '@/components/campus-picture';
import { EmergencyContacts } from '@/components/emergency-contacts';
import { Icon } from '@/components/icon';
import { Logo } from '@/components/logo';
import { Chip, ChipSlide } from '@/components/pieces';
import { PushCard } from '@/components/push-card';
import { TccLogo } from '@/components/tcc-logo';
import { Button } from '@/components/ui';
import { useCampusMap } from '@/lib/campus-map';
import { useIntroDone } from '@/lib/intro';
import { prepareNavigation } from '@/lib/navigation/engine';
import { quickPlaces, routeFromGate } from '@/lib/navigation/places';
import { formatMinutes } from '@/lib/navigation/session';
import { colors, fonts, radius, space, type } from '@/theme';

/** Phones shorter than this get a smaller headline and picture, so the button for directions still shows. */
const SHORT = 700;

/**
 * Welcome (guests): going somewhere comes first, and it needs no account. Search or pick a place, the student walks
 * there on the picture, and the big button gives directions. Then the ways in, alerts on this phone and the emergency
 * numbers.
 */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const short = height < SHORT;
  const introDone = useIntroDone();
  const { map, loading, retry } = useCampusMap();
  const [scene, setScene] = useState({ width: 0, height: 0 });
  const [picked, setPicked] = useState<string | null>(null);

  const places = useMemo(() => (map ? quickPlaces(prepareNavigation(map)) : []), [map]);
  const place = places.find((item) => item.id === picked) ?? places[0] ?? null;
  const route = useMemo(() => (map && place ? routeFromGate(prepareNavigation(map), place) : null), [map, place]);
  const line = useMemo(() => route?.nodes.map((node) => node.coord) ?? [], [route]);

  const onScene = (event: LayoutChangeEvent) => {
    const { width, height: tall } = event.nativeEvent.layout;
    setScene((now) => (now.width === width && now.height === tall ? now : { width, height: tall }));
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.hello, { paddingTop: insets.top + (short ? 10 : 16) }, short && styles.helloShort]}>
          <View style={styles.brand}>
            <View style={styles.disc}>
              <TccLogo size={34} />
            </View>
            <View style={styles.disc}>
              <Logo size={26} />
            </View>
            <Text style={styles.school} maxFontSizeMultiplier={1.3}>
              Tagoloan{'\n'}Community College
            </Text>
          </View>
          <Text style={[styles.headline, short && styles.headlineShort]} accessibilityRole="header" maxFontSizeMultiplier={1.2}>
            {short ? 'Find your way around TCC' : 'Find your way\naround TCC'}
          </Text>
        </View>

        <View style={[styles.scene, { flexBasis: short ? 176 : 244 }]} onLayout={onScene}>
          {map && route && place && scene.width > 0 ? (
            <CampusPicture
              map={map}
              look="scene"
              width={scene.width}
              height={scene.height}
              line={line}
              walkKey={place.id}
              seconds={6}
              play={introDone}
              lit={place.buildingId ?? null}
              flag={place.name}
              fit="campus"
              pad={{ top: short ? 50 : 58, right: 10, bottom: 34, left: 10 }}
              studentHeight={short ? 38 : 54}
            />
          ) : (
            <View style={styles.sceneEmpty}>
              {loading ? <ActivityIndicator color={colors.primary} size="large" /> : null}
              {!loading && !map ? (
                <>
                  <Text style={styles.sceneText}>The campus map needs the internet the first time.</Text>
                  <Button title="Try again" variant="quiet" slim onPress={retry} />
                </>
              ) : null}
            </View>
          )}
        </View>

        <View style={[styles.fold, short && styles.foldShort]}>
          <View style={styles.tight}>
            <Pressable
              onPress={() => router.push('/navigate')}
              accessibilityRole="search"
              accessibilityLabel="Where are you going? Search for a place"
              style={({ pressed }) => [styles.search, pressed && { backgroundColor: colors.tint }]}>
              <Icon name="search" size={22} color={colors.primary} strokeWidth={2.2} />
              <Text style={styles.searchText}>Where are you going?</Text>
            </Pressable>
            {places.length > 0 && (
              <ChipSlide>
                {places.map((item) => (
                  <Chip key={item.id} title={item.name} role="radio" on={item.id === place?.id} onPress={() => setPicked(item.id)} />
                ))}
              </ChipSlide>
            )}
          </View>

          {place && route ? (
            <View style={styles.tight}>
              <Button title={`Directions to ${place.name}`} icon="go" onPress={() => router.push({ pathname: '/navigate', params: { to: place.id } })} />
              <Text style={styles.note}>{formatMinutes(route.length)} walk from the gate. No account needed.</Text>
            </View>
          ) : null}

          <View style={styles.join}>
            <Text style={[type.body, { color: colors.muted }]}>An account adds your class schedule, saved places and Ask TCC NAV.</Text>
            <View style={styles.pair}>
              <Button title="Sign in" variant="quiet" slim grow onPress={() => router.push('/sign-in')} />
              <Button title="Create account" variant="quiet" slim grow onPress={() => router.push('/register')} />
            </View>
          </View>

          <PushCard compact />
          <EmergencyContacts />
        </View>
      </ScrollView>
    </View>
  );
}

const SKY = '#E4EFDA';

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SKY },
  content: { flexGrow: 1 },
  hello: { paddingHorizontal: space.lg, gap: 12 },
  helloShort: { gap: 8 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // White discs, so the seal's brown ring stands out on the light green.
  disc: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  school: { flex: 1, marginLeft: 2, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 19, color: colors.primary },
  headline: { fontFamily: fonts.bold, fontSize: 37, lineHeight: 40, letterSpacing: -0.7, color: colors.primary },
  headlineShort: { fontSize: 26, lineHeight: 30 },
  scene: { flexGrow: 1, flexShrink: 0, overflow: 'hidden' },
  sceneEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: space.lg },
  sceneText: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 23, color: '#33472A', textAlign: 'center' },
  fold: { marginTop: -26, paddingHorizontal: space.lg, paddingTop: 20, paddingBottom: space.xl, gap: 14, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: colors.bg },
  foldShort: { paddingTop: 16, gap: 10 },
  tight: { gap: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingHorizontal: space.md, borderWidth: 1.5, borderColor: colors.primary, borderRadius: radius.md, backgroundColor: colors.surface },
  searchText: { flex: 1, fontFamily: fonts.regular, fontSize: 17, lineHeight: 23, color: colors.muted },
  note: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.muted, textAlign: 'center' },
  join: { gap: 12, paddingTop: 14, paddingBottom: 4 },
  pair: { flexDirection: 'row', gap: 10 },
});
