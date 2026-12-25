import { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useCampusMap } from '@/lib/campus-map';
import { prepareNavigation } from '@/lib/navigation/engine';
import { quickPlaces, routeFromGate } from '@/lib/navigation/places';
import { colors } from '@/theme';
import { CampusPicture } from './campus-picture';
import { goBack, IconButton } from './ui';

const HEIGHT = 190;

/** The top of Sign in: the student walking across the campus at night, like the website's sign-in page. */
export function NightWalk() {
  const insets = useSafeAreaInsets();
  const { map } = useCampusMap();
  const [width, setWidth] = useState(0);
  const line = useMemo(() => {
    if (!map) return [];
    const navigation = prepareNavigation(map);
    const place = quickPlaces(navigation).at(-1);
    return (place && routeFromGate(navigation, place)?.nodes.map((node) => node.coord)) ?? [];
  }, [map]);
  const height = HEIGHT + insets.top;

  return (
    <View style={[styles.top, { height }]} onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="night" x1="0" y1="0" x2="1" y2="0.6">
            <Stop offset="0" stopColor="#4A131F" />
            <Stop offset="0.6" stopColor="#64202F" />
            <Stop offset="1" stopColor="#4A131F" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#night)" />
      </Svg>
      {map && width > 0 && line.length > 1 && (
        <CampusPicture map={map} look="night" width={width} height={height} line={line} walkKey="night" seconds={11} fit="line" pad={{ top: 50 + insets.top, right: 60, bottom: 46, left: 60 }} studentHeight={62} />
      )}
      <View style={[styles.back, { top: insets.top + 6 }]}>
        <IconButton icon="back" label="Back" size={26} color={colors.white} onPress={goBack} dark />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { overflow: 'hidden', backgroundColor: '#4A131F' },
  back: { position: 'absolute', left: 8 },
});
