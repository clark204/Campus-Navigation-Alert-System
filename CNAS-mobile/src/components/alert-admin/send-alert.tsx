import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { alertForm, alertsStore, dashboardStore, type AlertFormData, type AlertTypeOption } from '@/lib/admin';
import { api, ApiError, errorMessage } from '@/lib/api';
import type { CampusMap } from '@/lib/campus-map';
import { buildingAt, locationLabel } from '@/lib/incident';
import { isAdmin } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { useToast } from '@/lib/toasts';
import type { AlertSeverity } from '@/lib/types';
import { colors, floating, fonts, radius, space, type } from '@/theme';
import { Icon } from '../icon';
import { Chip, Chips, Paper, Row, StepPath, SwitchRow } from '../pieces';
import { Bar, Button, goBack, Notice, Screen } from '../ui';
import { KindPicker, LevelPicker } from './parts';
import { PinMap } from './pin-map';
import { PhonePreview, WordingFields, wordingReady } from './wording';

type Position = [number, number];

type Draft = {
  type: AlertTypeOption['value'];
  severity: AlertSeverity;
  title: string;
  message: string;
  what_to_do: string;
  instructions: string;
  is_drill: boolean;
  pin: Position | null;
  radius: number;
  buildings: string[];
};

const TITLE = 'Send an alert';
const STEPS = ['What', 'Where', 'Check'];
/** The fields shown on the last step; anything else the server refuses is written above the button. */
const WORDS = ['title', 'message', 'what_to_do', 'instructions'];

/**
 * "Send an alert" for the admin and trusted senders, in three steps, like the web form (alert-send-form, alert-picker.js):
 * 1. What: the kind (its level and words are filled in), how serious, a drill or not;
 * 2. Where: tap the map (the building under the spot is added), the size of the area, more buildings, or the whole campus;
 * 3. Check: the phone people will see and its words, then POST /api/alerts. The server checks it all (StoreAlertRequest).
 */
export function SendAlertScreen() {
  const { user } = useSession();
  const [form, setForm] = useState<AlertFormData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // The words the kind filled in: picking another kind only swaps them while the sender hasn't changed them (web rule).
  const [template, setTemplate] = useState<AlertTypeOption['template'] | null>(null);
  const [autoBuilding, setAutoBuilding] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const toast = useToast();

  useEffect(() => {
    alertForm().then(
      (data) => {
        setForm(data);
        const first = data.types[0];
        setDraft({ type: first.value, severity: first.severity, ...first.template, is_drill: false, pin: null, radius: data.default_radius, buildings: [] });
        setTemplate(first.template);
      },
      (failure) => setLoadError(errorMessage(failure)),
    );
  }, []);

  // Back goes one step back, the phone's own Back too.
  const back = () => (step === 0 ? goBack() : setStep(step - 1));
  const stepNow = useRef(step);
  useEffect(() => {
    stepNow.current = step;
  });
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stepNow.current === 0) return false;
      setStep(stepNow.current - 1);
      return true;
    });
    return () => listener.remove();
  }, []);

  if (!form || !draft || !template) {
    return <Screen title={TITLE}>{loadError ? <Notice tone="error">{loadError}</Notice> : <ActivityIndicator color={colors.primary} />}</Screen>;
  }

  const set = (patch: Partial<Draft>) => {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    setErrors({});
  };
  const pickKind = (option: AlertTypeOption) => {
    const untouched = (['title', 'message', 'what_to_do', 'instructions'] as const).every((field) => draft[field] === template[field]);
    set({ type: option.value, severity: option.severity, ...(untouched ? option.template : {}) });
    setTemplate(option.template);
  };
  const names = draft.buildings.map((code) => form.buildings.find((b) => b.code === code)?.name ?? code);
  const place = locationLabel(names, draft.pin !== null);
  const level = form.severities.find((s) => s.value === draft.severity)!;
  const kind = form.types.find((t) => t.value === draft.type)!;

  const dropPin = (position: Position, map: CampusMap) => {
    const under = buildingAt(position, map.buildings);
    let buildings = draft.buildings;
    // The building the last spot added is taken off when the spot moves away from it (the web picker's autoBuilding).
    if (autoBuilding && autoBuilding !== under) buildings = buildings.filter((code) => code !== autoBuilding);
    let auto: string | null = autoBuilding === under ? autoBuilding : null;
    if (under && !buildings.includes(under) && form.buildings.some((b) => b.code === under)) {
      buildings = [...buildings, under];
      auto = under;
    }
    setAutoBuilding(auto);
    set({ pin: position, buildings });
  };
  const wholeCampus = () => {
    set({ pin: null, buildings: [] });
    setAutoBuilding(null);
  };
  const toggleBuilding = (code: string) => {
    if (code === autoBuilding) setAutoBuilding(null);
    set({ buildings: draft.buildings.includes(code) ? draft.buildings.filter((c) => c !== code) : [...draft.buildings, code] });
  };

  const send = async () => {
    setBusy(true);
    setErrors({});
    try {
      const result = await api<{ message: string }>('/alerts', {
        method: 'POST',
        body: {
          type: draft.type,
          severity: draft.severity,
          title: draft.title,
          message: draft.message,
          what_to_do: draft.what_to_do || null,
          instructions: draft.instructions || null,
          is_drill: draft.is_drill,
          latitude: draft.pin?.[1] ?? null,
          longitude: draft.pin?.[0] ?? null,
          danger_radius_m: draft.pin ? draft.radius : null,
          building_codes: draft.buildings,
        },
      });
      alertsStore.load(true);
      toast(result.message);
      router.back();
    } catch (failure) {
      setErrors(failure instanceof ApiError && failure.status === 422 ? failure.fields : { all: errorMessage(failure) });
    } finally {
      setBusy(false);
    }
  };

  if (step === 0) {
    return (
      <Screen title={TITLE} foot={<Button title="Next: where" grow onPress={() => setStep(1)} />}>
        <StepPath steps={STEPS} now={0} />
        <View style={styles.part}>
          <Text style={type.heading} accessibilityRole="header">
            What is happening?
          </Text>
          <KindPicker types={form.types} value={draft.type} onChange={pickKind} />
        </View>
        <View style={styles.part}>
          <Text style={type.heading} accessibilityRole="header">
            How serious?
          </Text>
          <LevelPicker levels={form.severities} value={draft.severity} onChange={(severity) => set({ severity })} />
        </View>
        <Paper>
          <SwitchRow first title="This is a drill" detail="Phones say so, with hazard tape and a softer sound" value={draft.is_drill} onChange={(is_drill) => set({ is_drill })} />
        </Paper>
      </Screen>
    );
  }

  if (step === 1) {
    return (
      <WhereStep
        draft={draft}
        form={form}
        place={place}
        campusWide={kind.campus_wide}
        onTap={dropPin}
        onWholeCampus={wholeCampus}
        onRadius={(meters) => set({ radius: meters })}
        onToggleBuilding={toggleBuilding}
        onBack={back}
        onNext={() => setStep(2)}
      />
    );
  }

  const other = Object.entries(errors)
    .filter(([field]) => !WORDS.includes(field))
    .map(([, text]) => text);
  // Only the administrator's app knows how many phones and browsers there are.
  const reach = isAdmin(user) ? dashboardStore.get().data?.reach : undefined;

  return (
    <Screen
      title={TITLE}
      onBack={back}
      foot={
        <View style={styles.sendFoot}>
          {other.length > 0 && <Notice tone="error">{other.join('\n')}</Notice>}
          <Text style={[type.small, styles.center]}>{reach ? `${reach.phones + reach.browsers} phones and browsers get it right away` : 'Everyone gets it right away, with your name on it'}</Text>
          <Button
            title={draft.is_drill ? 'Send the drill to everyone now' : 'Send to everyone now'}
            variant="danger"
            icon="megaphone"
            loadingTitle="Sending…"
            loading={busy}
            disabled={!wordingReady(draft, draft.severity)}
            onPress={send}
          />
        </View>
      }>
      <StepPath steps={STEPS} now={2} />
      <PhonePreview
        wording={draft}
        severity={draft.severity}
        severityLabel={level.label}
        icon={draft.type}
        isDrill={draft.is_drill}
        location={place}
        place={{
          building_codes: draft.buildings,
          latitude: draft.pin?.[1] ?? null,
          longitude: draft.pin?.[0] ?? null,
          danger_radius_m: draft.pin ? draft.radius : null,
          has_location: draft.pin !== null || draft.buildings.length > 0,
        }}
      />
      <Paper>
        <Row
          first
          icon="pin"
          title={place}
          detail={`${level.label}${draft.is_drill ? ', a drill' : ''}${draft.pin ? `, ${draft.radius} m around the spot` : ''}`}
          onPress={() => setStep(1)}
          hint="Changes the place"
        />
      </Paper>
      <WordingFields value={draft} onChange={set} severity={draft.severity} limits={form.limits} errors={errors} />
    </Screen>
  );
}

type WhereProps = {
  draft: Draft;
  form: AlertFormData;
  place: string;
  /** Storms and earthquakes hit the whole campus: the sheet says so while there is no spot. */
  campusWide: boolean;
  onTap: (position: Position, map: CampusMap) => void;
  onWholeCampus: () => void;
  onRadius: (radius: number) => void;
  onToggleBuilding: (code: string) => void;
  onBack: () => void;
  onNext: () => void;
};

function WhereStep({ draft, form, place, campusWide, onTap, onWholeCampus, onRadius, onToggleBuilding, onBack, onNext }: WhereProps) {
  const insets = useSafeAreaInsets();
  const [listOpen, setListOpen] = useState(false);
  const marked = draft.pin !== null || draft.buildings.length > 0;
  const hint = draft.pin
    ? 'Tap another place to move it'
    : campusWide
      ? 'It usually hits the whole campus. Tap the map only if one place is hit.'
      : 'Tap the map where it is, or leave it for the whole campus.';

  return (
    <SafeAreaView style={styles.where} edges={['top', 'left', 'right']}>
      <Bar title={TITLE} onBack={onBack} />
      <View style={styles.steps}>
        <StepPath steps={STEPS} now={1} />
      </View>
      <View style={styles.flex}>
        <PinMap pin={draft.pin} radius={draft.pin ? draft.radius : null} buildingCodes={draft.buildings} onTap={onTap} />
      </View>
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 14 }]}>
        <View style={styles.between}>
          <View style={styles.flex} accessibilityLiveRegion="polite">
            <Text style={type.heading}>{place}</Text>
            <Text style={type.small}>{hint}</Text>
          </View>
          {marked && <Button title="Whole campus" variant="link" onPress={onWholeCampus} />}
        </View>
        {draft.pin && (
          <View style={styles.size}>
            <Text style={styles.sizeText}>Size of the area</Text>
            <Chips>
              {form.radii.map((meters) => (
                <Chip key={meters} title={`${meters} m`} role="radio" on={draft.radius === meters} label={`${meters} meters around the spot`} onPress={() => onRadius(meters)} />
              ))}
            </Chips>
          </View>
        )}
        <Button title={listOpen ? 'Hide the buildings' : `Choose buildings${draft.buildings.length ? ` (${draft.buildings.length})` : ''}`} variant="link" icon={listOpen ? 'down' : 'up'} onPress={() => setListOpen(!listOpen)} />
        {listOpen && (
          <ScrollView style={styles.buildings}>
            <Chips>
              {form.buildings.map((building) => {
                const on = draft.buildings.includes(building.code);
                return <Chip key={building.code} title={building.name} icon={on ? 'check' : undefined} on={on} onPress={() => onToggleBuilding(building.code)} />;
              })}
            </Chips>
          </ScrollView>
        )}
        <Button title="Next: check" onPress={onNext} />
      </View>
    </SafeAreaView>
  );
}

/** The red "Send an alert", for the overview and the senders' own page. */
export function SendAlertButton({ area }: { area: '/admin' | '/portal' }) {
  return <Button title={TITLE} variant="danger" icon="megaphone" onPress={() => router.push(`${area}/send-alert`)} />;
}

/** Green check and one line: nothing is active. */
export function NoAlertLine() {
  return (
    <View style={styles.none}>
      <Icon name="check" size={22} color={colors.safe} strokeWidth={2.6} />
      <Text style={styles.noneText}>No active alert</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: 'center' },
  part: { gap: 12 },
  sendFoot: { flex: 1, gap: 10 },
  where: { flex: 1, backgroundColor: colors.bg },
  steps: { paddingHorizontal: space.lg, paddingTop: 8, paddingBottom: 14 },
  sheet: { ...floating, gap: 12, paddingHorizontal: space.lg, paddingTop: 18, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, backgroundColor: colors.surface },
  between: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  size: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  sizeText: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.text },
  buildings: { maxHeight: 170 },
  none: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noneText: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.safe },
});
