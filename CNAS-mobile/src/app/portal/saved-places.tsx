import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { GoButton, Paper, Row } from '@/components/pieces';
import { LoadState } from '@/components/portal-parts';
import { StillMap } from '@/components/still-map';
import { Body, Button, Notice, Screen } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useCampusMap } from '@/lib/campus-map';
import { prepareNavigation } from '@/lib/navigation/engine';
import { placesStore, toggleSavedPlace, useResource } from '@/lib/portal-data';
import type { SavedPlace } from '@/lib/types';
import { colors, floating, fonts, space, type } from '@/theme';

const directions = (place: SavedPlace) => router.push({ pathname: '/navigate', params: { to: place.code } });

/**
 * "Saved places", like the portal page: the rooms the user saved (the star on the navigation card) and the ones they
 * last started directions to, numbered on the real map. Go opens directions; Edit takes one out. The last copy shows offline.
 */
export default function SavedPlaces() {
  const places = useResource(placesStore);
  const { map } = useCampusMap();
  const navigation = useMemo(() => (map ? prepareNavigation(map) : null), [map]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const saved = places.data?.saved ?? [];
  const recent = places.data?.recent ?? [];

  const remove = async (place: SavedPlace) => {
    setRemoving(place.code);
    setError(null);
    try {
      await toggleSavedPlace(place);
    } catch (failure) {
      setError(`${place.name} wasn’t removed. ${errorMessage(failure)}`);
    } finally {
      setRemoving(null);
    }
  };

  const clearRecent = async () => {
    setClearing(true);
    setError(null);
    try {
      await api('/places/recent', { method: 'DELETE' });
      placesStore.set({ saved, recent: [] });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setClearing(false);
    }
  };

  // Where each saved room is on the campus, numbered like the list under the map.
  const spots = navigation
    ? saved.flatMap((place, index) => {
        const nodeId = navigation.placeById.get(place.code)?.nodeId;
        const at = nodeId ? navigation.graph.nodes.get(nodeId)?.coord : undefined;
        return at ? [{ key: place.code, at, node: <Number value={index + 1} floating /> }] : [];
      })
    : [];

  return (
    <Screen
      title="Saved places"
      onRefresh={() => placesStore.load(true)}
      refreshing={places.loading && places.data !== null}
      action={
        saved.length > 0 ? (
          <View style={styles.edit}>
            <Button title={editing ? 'Done' : 'Edit'} variant="link" onPress={() => setEditing(!editing)} />
          </View>
        ) : undefined
      }>
      {spots.length > 0 && <StillMap style={styles.map} fit={spots.map((spot) => spot.at)} pad={{ top: 50, right: 50, bottom: 40, left: 50 }} marks={spots} />}
      <LoadState resource={places} what="saved places" onRetry={() => placesStore.load(true)} />
      {error ? <Notice tone="error">{error}</Notice> : null}

      {places.data && (
        <>
          {saved.length === 0 ? (
            <Paper pad style={styles.empty}>
              <Text style={type.heading}>Nothing saved yet</Text>
              <Body muted>Open directions to a room and press Save. It stays here, one tap away.</Body>
              <Button title="Find a room" icon="search" onPress={() => router.push('/navigate')} />
            </Paper>
          ) : (
            <Paper>
              {saved.map((place, index) => (
                <Row
                  key={place.code}
                  first={index === 0}
                  icon={<Number value={index + 1} />}
                  title={place.name}
                  detail={place.location}
                  end={
                    editing ? (
                      <Button title={removing === place.code ? 'Removing…' : 'Remove'} variant="quiet" slim disabled={removing !== null} onPress={() => remove(place)} />
                    ) : (
                      <GoButton label={`Directions to ${place.name}`} onPress={() => directions(place)} />
                    )
                  }
                />
              ))}
            </Paper>
          )}

          {recent.length > 0 && (
            <View style={styles.recent}>
              <View style={styles.recentHead}>
                <Text style={[type.row, styles.flex]} accessibilityRole="header">
                  Recent
                </Text>
                <Button title={clearing ? 'Clearing…' : 'Clear'} variant="link" disabled={clearing} onPress={clearRecent} />
              </View>
              <Paper>
                {recent.map((place, index) => (
                  <Row key={place.code} first={index === 0} icon="history" title={place.name} detail={place.location} label={`Directions to ${place.name}`} onPress={() => directions(place)} />
                ))}
              </Paper>
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

function Number({ value, floating: onMap }: { value: number; floating?: boolean }) {
  return (
    <View style={[styles.number, onMap && styles.numberOnMap]}>
      <Text style={styles.numberText} allowFontScaling={false}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  edit: { paddingRight: 12 },
  map: { height: 220, marginHorizontal: -space.lg, marginTop: -space.sm },
  empty: { gap: 12 },
  number: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.amber },
  numberOnMap: { borderWidth: 2.5, borderColor: colors.white, ...floating },
  numberText: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 19, color: colors.onAmber },
  recent: { gap: 4 },
  recentHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
});
