import { Pressable, StyleSheet, Text, View } from 'react-native';

import { campusNow, formatTime, roomOf } from '@/lib/schedule';
import type { ClassItem } from '@/lib/types';
import { colors, fonts } from '@/theme';
import { GoButton } from './pieces';
import { Student, useWalk } from './student';

// A day as a road (the website's day line): the classes stand on it, and the student is where the time is now. Across on
// Home, down on the schedule.

const hours = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return h + m / 60;
};
const hourLabel = (hour: number) => `${hour % 12 === 0 ? 12 : hour % 12} ${hour % 24 < 12 ? 'AM' : 'PM'}`;
/** "1:00 to 3:00 PM", or with both halves of the day: "11:00 AM to 1:00 PM". */
const range = (item: ClassItem) => {
  const [start, end] = [formatTime(item.starts_at), formatTime(item.ends_at)];
  return `${start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start} to ${end}`;
};

type Standing = { item: ClassItem; from: number; to: number; lane: number; lanes: number };

/** Two classes at the same time share the road, side by side. */
function stand(classes: ClassItem[]): Standing[] {
  const placed: Standing[] = [];
  let group: Standing[] = [];
  let groupEnd = -1;
  const close = () => {
    const lanes = Math.max(0, ...group.map((one) => one.lane)) + 1;
    group.forEach((one) => (one.lanes = lanes));
    group = [];
  };
  for (const item of classes) {
    const from = hours(item.starts_at);
    const to = Math.max(hours(item.ends_at), from + 0.25);
    if (from >= groupEnd) close();
    const taken = new Set(group.filter((one) => one.to > from).map((one) => one.lane));
    let lane = 0;
    while (taken.has(lane)) lane++;
    const one = { item, from, to, lane, lanes: 1 };
    group.push(one);
    placed.push(one);
    groupEnd = Math.max(groupEnd, to);
  }
  close();
  return placed;
}

const TRACK = 188;
const BLOCK = 142;
// The school day the road shows at least, in hours.
const OPENS = 7;
const CLOSES = 17;
/** A block narrower than this share of the road writes its name upwards. */
const THIN = 0.16;

/** Today, from left to right. Press a class to open it. `classes`: today's, in order. */
export function DayTrack({ classes, onOpen }: { classes: ClassItem[]; onOpen: (item: ClassItem) => void }) {
  const now = hours(campusNow().time);
  const standing = stand(classes);
  const start = Math.min(OPENS, ...standing.map((one) => Math.floor(one.from)));
  const end = Math.max(CLOSES, ...standing.map((one) => Math.ceil(one.to)));
  const share = (hour: number) => Math.min(1, Math.max(0, (hour - start) / (end - start)));
  const walk = useWalk('today', 1.6);
  const at = share(now) * (1 - (1 - walk.share) ** 3);
  const inside = now > start && now < end;
  // The hours written under the road: the two ends and where classes begin, not on top of each other.
  const labels: number[] = [];
  for (const hour of [start, end, ...standing.map((one) => one.from)]) {
    if (Number.isInteger(hour) && labels.every((other) => Math.abs(share(other) - share(hour)) > 0.17) && (!inside || Math.abs(share(hour) - share(now)) > 0.2)) labels.push(hour);
  }
  return (
    <View style={[styles.track, standing.length === 0 && styles.trackEmpty]}>
      {standing.map(({ item, from, to, lane, lanes }) => {
        const done = to <= now;
        const on = !done && from <= now + 1 && standing.every((other) => other.from >= from || other.to <= now);
        const thin = (to - from) / (end - start) < THIN;
        const height = BLOCK / lanes;
        return (
          <Pressable
            key={item.id}
            onPress={() => onOpen(item)}
            accessibilityRole="button"
            accessibilityLabel={`${item.subject}, ${range(item)}, ${roomOf(item).label}`}
            style={[styles.blockBox, { left: `${share(from) * 100}%`, width: `${(share(to) - share(from)) * 100}%`, height, bottom: 44 + lane * height }]}>
            <View style={[styles.block, done && styles.blockDone, on && styles.blockOn]}>
              {thin ? (
                <View style={[styles.up, { width: height - 14 }]}>
                  <Text style={[styles.blockName, done && styles.inkDone]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                    {item.subject}
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={[styles.blockName, done && styles.inkDone]} numberOfLines={2} maxFontSizeMultiplier={1.15}>
                    {item.subject}
                  </Text>
                  <Text style={[styles.blockSmall, done && styles.inkDone]} numberOfLines={2} maxFontSizeMultiplier={1.15}>
                    {roomOf(item).kind === 'room' ? item.room_name : roomOf(item).kind === 'online' ? 'Online' : item.room_text}
                  </Text>
                </>
              )}
            </View>
          </Pressable>
        );
      })}
      <View style={styles.road}>
        <View style={[styles.roadWalked, { width: `${at * 100}%` }]} />
      </View>
      {labels.map((hour) => (
        <Text key={hour} style={[styles.hour, hour === start ? { left: 0 } : hour === end ? { right: 0 } : { left: `${share(hour) * 100}%`, transform: [{ translateX: '-50%' }] }]} maxFontSizeMultiplier={1.15}>
          {hourLabel(hour)}
        </Text>
      ))}
      <View style={[styles.walker, { left: `${at * 100}%` }]} pointerEvents="none">
        <Student height={62} strides={at * 7} pace={walk.pace} />
        {inside && <Clock style={styles.clockUnder} />}
      </View>
    </View>
  );
}

function Clock({ style }: { style: object }) {
  return (
    <View style={[styles.clock, style]}>
      <Text style={styles.clockText} maxFontSizeMultiplier={1.15}>
        {formatTime(campusNow().time)}
      </Text>
    </View>
  );
}

const HOUR = 62;
const HEAD = 34;
/** A class is never lower than this, so its name and Go always fit; a day with short classes gets a longer road. */
const LOWEST = 58;

/** One day going down: each class is as tall as it is long. `today`: the student stands at the time it is now. */
export function DayRoad({ classes, today, onOpen, onGo }: { classes: ClassItem[]; today: boolean; onOpen: (item: ClassItem) => void; onGo: (code: string) => void }) {
  const standing = stand(classes);
  const now = hours(campusNow().time);
  const start = Math.max(0, Math.min(...standing.map((one) => Math.floor(one.from))) - 1);
  const end = Math.min(24, Math.max(...standing.map((one) => Math.ceil(one.to)), start + 4));
  const hour = Math.min(150, Math.max(HOUR, ...standing.map((one) => LOWEST / (one.to - one.from))));
  const y = (time: number) => HEAD + (Math.min(end, Math.max(start, time)) - start) * hour;
  const labels = Array.from({ length: end - start + 1 }, (_, i) => start + i).filter((time) => !today || Math.abs(y(time) - y(now)) > 20);
  return (
    <View style={{ height: y(end) + 16 }}>
      <View style={[styles.lane, { top: today ? HEAD : 0 }]}>
        {today && <View style={[styles.laneWalked, { height: y(now) - HEAD }]} />}
      </View>
      {labels.map((time) => (
        <Text key={time} style={[styles.side, { top: y(time) - 9 }]} maxFontSizeMultiplier={1.15}>
          {hourLabel(time)}
        </Text>
      ))}
      <View style={styles.classes} pointerEvents="box-none">
      {standing.map(({ item, from, to, lane, lanes }) => {
        const done = today && to <= now;
        const height = (to - from) * hour - 5;
        const tall = height >= 92;
        const room = roomOf(item);
        const where = room.kind === 'online' ? 'Online' : room.kind === 'tba' ? 'No room yet' : room.label;
        return (
          <View key={item.id} style={[styles.classBox, { top: y(from), height, left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%` }]}>
            <View style={[styles.class, done && styles.classDone]}>
              <Pressable
                onPress={() => onOpen(item)}
                accessibilityRole="button"
                accessibilityHint="Opens this class to change or delete it"
                accessibilityLabel={`${item.subject}${item.section ? `, ${item.section}` : ''}, ${range(item)}, ${room.label}`}
                style={({ pressed }) => [styles.classText, !tall && styles.classTextLow, pressed && styles.pressed]}>
                <Text style={[styles.className, done && styles.inkDone]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                  {item.subject}
                </Text>
                {tall ? (
                  <Text style={[styles.classSmall, done && styles.inkDone]} numberOfLines={3} maxFontSizeMultiplier={1.15}>
                    {[range(item), where, height > 130 ? item.section : null].filter(Boolean).join('\n')}
                  </Text>
                ) : (
                  <Text style={[styles.classSmall, done && styles.inkDone]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                    {`${formatTime(item.starts_at).replace(/ [AP]M$/, '')}, ${where}`}
                  </Text>
                )}
              </Pressable>
              {done ? (
                <Text style={[styles.doneWord, tall && styles.atEnd]}>Done</Text>
              ) : item.room_code ? (
                <View style={tall && styles.atEnd}>
                  <GoButton label={`Directions to ${room.label}`} onPress={() => onGo(item.room_code!)} />
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
      </View>
      {today && (
        <View style={[styles.down, { top: y(now) - 60 }]} pointerEvents="none">
          <Student height={62} />
        </View>
      )}
      {today && <Clock style={{ left: 0, top: y(now) - 12 }} />}
    </View>
  );
}

const ROAD_LEFT = 62;
const CLASS_LEFT = 98;

const styles = StyleSheet.create({
  track: { height: TRACK, marginTop: 24 },
  trackEmpty: { height: 104, marginTop: 18 },
  road: { position: 'absolute', left: 0, right: 0, bottom: 26, height: 12, borderRadius: 9, backgroundColor: colors.road, overflow: 'hidden' },
  roadWalked: { height: '100%', borderRadius: 9, backgroundColor: colors.amber },
  hour: { position: 'absolute', bottom: 0, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted, fontVariant: ['tabular-nums'] },
  blockBox: { position: 'absolute', paddingRight: 3 },
  block: { flex: 1, paddingHorizontal: 6, paddingVertical: 8, borderRadius: 12, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: colors.primary, overflow: 'hidden' },
  blockDone: { backgroundColor: colors.road },
  blockOn: { borderWidth: 3, borderColor: colors.secondary, paddingHorizontal: 3, paddingVertical: 5 },
  blockName: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: colors.white },
  blockSmall: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 17, color: colors.white },
  inkDone: { color: '#4A5056' },
  up: { position: 'absolute', top: '50%', left: '50%', height: 20, transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { rotate: '-90deg' }], alignItems: 'center', justifyContent: 'center' },
  walker: { position: 'absolute', bottom: 30, width: 38, height: 62, marginLeft: -19, alignItems: 'center' },
  clock: { position: 'absolute', zIndex: 2, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, borderWidth: 2, borderColor: colors.white, backgroundColor: colors.primaryHover },
  clockUnder: { top: 65, width: 84, alignItems: 'center' },
  clockText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 19, color: colors.white, fontVariant: ['tabular-nums'] },
  lane: { position: 'absolute', left: ROAD_LEFT, bottom: 8, width: 12, borderRadius: 9, backgroundColor: colors.road, overflow: 'hidden' },
  laneWalked: { borderRadius: 9, backgroundColor: colors.amber },
  side: { position: 'absolute', left: 0, width: ROAD_LEFT - 10, textAlign: 'right', fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted, fontVariant: ['tabular-nums'] },
  classes: { position: 'absolute', left: CLASS_LEFT, right: 0, top: 0, bottom: 0 },
  classBox: { position: 'absolute', paddingRight: 3 },
  class: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8, borderRadius: 14, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, backgroundColor: colors.primary },
  classDone: { backgroundColor: colors.road },
  classText: { flex: 1, alignSelf: 'stretch', paddingLeft: 12, paddingTop: 10 },
  classTextLow: { paddingTop: 0, justifyContent: 'center' },
  className: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.white },
  classSmall: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20, color: colors.white },
  doneWord: { paddingRight: 6, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: '#4A5056' },
  atEnd: { alignSelf: 'flex-end', paddingBottom: 8 },
  pressed: { opacity: 0.75 },
  down: { position: 'absolute', left: ROAD_LEFT - 13, width: 38, alignItems: 'center' },
});
