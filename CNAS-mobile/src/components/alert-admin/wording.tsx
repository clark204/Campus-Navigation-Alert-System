import { StyleSheet, Text, View } from 'react-native';

import type { AlertFormData } from '@/lib/admin';
import type { Alert, AlertSeverity } from '@/lib/types';
import { colors, fonts } from '@/theme';
import { DangerMap, HazardTape } from '../alert-parts';
import { Icon } from '../icon';
import { Kind } from '../pieces';
import { Field } from '../ui';

export type Wording = { title: string; message: string; what_to_do: string; instructions: string };

type FieldsProps = { value: Wording; onChange: (patch: Partial<Wording>) => void; severity: AlertSeverity; limits: AlertFormData['limits']; errors?: Record<string, string | undefined> };

/** How many letters are left, once it gets close. */
const left = (text: string, limit: number) => (limit - text.length <= 15 ? `${limit - text.length} letters left` : undefined);

/**
 * The words of an alert, like the web's admin/alert-wording-fields: the title, what people should do (one sentence, the
 * bold line on the takeover, the popup and the push; an emergency needs it), then what is under "More details". The
 * server checks the same limits (UpdateAlertRequest::wordingRules).
 */
export function WordingFields({ value, onChange, severity, limits, errors = {} }: FieldsProps) {
  return (
    <>
      <Field label="Title" value={value.title} onChangeText={(title) => onChange({ title })} maxLength={limits.title} hint={left(value.title, limits.title)} error={errors.title} autoCorrect />
      <Field
        label={severity === 'emergency' ? 'What people should do' : 'What people should do (optional)'}
        value={value.what_to_do}
        onChangeText={(what_to_do) => onChange({ what_to_do })}
        maxLength={limits.what_to_do}
        placeholder="Leave the building now. Go to the open field."
        hint={left(value.what_to_do, limits.what_to_do)}
        error={errors.what_to_do}
        multiline
        autoCorrect
      />
      <Field label="What is happening" value={value.message} onChangeText={(message) => onChange({ message })} multiline maxLength={1000} error={errors.message} autoCorrect />
      <Field
        label="More instructions (optional)"
        value={value.instructions}
        onChangeText={(instructions) => onChange({ instructions })}
        multiline
        maxLength={2000}
        hint="People read these under “More details”."
        error={errors.instructions}
        autoCorrect
      />
    </>
  );
}

/** "What people should do" is needed for an emergency (like the server); the title and message always. */
export const wordingReady = (wording: Wording, severity: AlertSeverity) =>
  wording.title.trim() !== '' && wording.message.trim() !== '' && (severity !== 'emergency' || wording.what_to_do.trim() !== '');

type Place = Pick<Alert, 'building_codes' | 'latitude' | 'longitude' | 'danger_radius_m' | 'has_location'>;
type PreviewProps = { wording: Wording; severity: AlertSeverity; severityLabel: string; icon: Alert['type']; isDrill: boolean; location: string; place: Place };

/** A small phone with what people will see: the takeover, the warning's popup, or the advisory's message. */
export function PhonePreview({ wording, severity, severityLabel, icon, isDrill, location, place }: PreviewProps) {
  const title = wording.title.trim() || 'No title yet';
  const todo = wording.what_to_do.trim();
  return (
    <View style={styles.wrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.phone}>
        {severity === 'emergency' ? (
          <View style={styles.takeover}>
            {isDrill && <HazardTape height={8} />}
            <View style={styles.inside}>
              {isDrill && <Text style={styles.drill} allowFontScaling={false}>This is a drill</Text>}
              <View style={styles.head}>
                <View style={styles.dot}>
                  <Icon name={icon} size={18} color={colors.alarm} strokeWidth={2.2} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={2} allowFontScaling={false}>
                    {title}
                  </Text>
                  <Text style={styles.where} numberOfLines={1} allowFontScaling={false}>
                    {location}
                  </Text>
                </View>
              </View>
              <Text style={styles.todo} numberOfLines={4} allowFontScaling={false}>
                {todo || 'Say what people should do'}
              </Text>
              <View style={styles.map}>
                <DangerMap alert={place} bottom={6} />
              </View>
              <Text style={styles.safe} allowFontScaling={false}>
                I’m safe
              </Text>
              <Text style={styles.help} allowFontScaling={false}>
                I need help
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.page}>
            <View style={styles.ghost} />
            <View style={[styles.ghost, styles.ghostTall]} />
            <View style={[styles.pop, severity === 'warning' && styles.popWarning]}>
              <View style={styles.head}>
                <Kind icon={icon} level={isDrill ? 'drill' : severity} size={26} />
                <Text style={[styles.popTitle, styles.flex]} numberOfLines={2} allowFontScaling={false}>
                  {severity === 'warning' ? title : `${isDrill ? 'Drill' : severityLabel}: ${title}`}
                </Text>
              </View>
              {todo ? (
                <Text style={styles.popText} numberOfLines={3} allowFontScaling={false}>
                  {todo}
                </Text>
              ) : null}
              {severity === 'warning' && (
                <Text style={styles.ok} allowFontScaling={false}>
                  OK
                </Text>
              )}
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  wrap: { alignItems: 'center' },
  phone: { width: 206, height: 372, borderRadius: 28, borderWidth: 5, borderColor: colors.drill, overflow: 'hidden', backgroundColor: colors.bg },
  takeover: { flex: 1, backgroundColor: colors.alarm },
  inside: { flex: 1, gap: 7, padding: 12, paddingTop: 16 },
  drill: { alignSelf: 'flex-start', paddingHorizontal: 6, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.hazard, fontFamily: fonts.bold, fontSize: 11, lineHeight: 17, color: colors.drill },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  title: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 19, color: colors.white },
  where: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 15, color: colors.white },
  todo: { padding: 8, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.alarmDeep, fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.white },
  map: { flex: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.field },
  safe: { height: 30, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.white, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 12, lineHeight: 30, color: colors.alarmDeep },
  help: { height: 30, borderRadius: 8, borderWidth: 1.5, borderColor: colors.white, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 12, lineHeight: 26, color: colors.white },
  page: { flex: 1, justifyContent: 'flex-end', gap: 8, padding: 10 },
  ghost: { height: 44, borderRadius: 10, backgroundColor: colors.road },
  ghostTall: { height: 90 },
  pop: { gap: 7, marginTop: 6, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  popWarning: { borderWidth: 2, borderColor: colors.warning },
  popTitle: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 16, color: colors.text },
  popText: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 15, color: colors.text },
  ok: { height: 28, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.primary, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 12, lineHeight: 28, color: colors.white },
});
