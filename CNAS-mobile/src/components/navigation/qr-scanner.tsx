import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Navigation, Place } from '@/lib/navigation/engine';
import { readQr } from '@/lib/navigation/places';
import { colors, fonts, space } from '@/theme';
import { Button, IconButton } from '../ui';

const NOT_CNAS_MS = 2500;

type Props = {
  navigation: Navigation;
  visible: boolean;
  /** Why the code is scanned, under the viewfinder. */
  hint: string;
  onClose: () => void;
  onScan: (scan: { from: Place | null; to: Place | null }) => void;
};

/** Scans the CNAS QR codes posted on campus (the web's /navigate?from=<place> links). */
export function QrScanner({ navigation, visible, hint, onClose, onScan }: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [notCnas, setNotCnas] = useState(false);
  const done = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible) return;
    done.current = false;
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [visible, permission, requestPermission]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const scanned = ({ data }: BarcodeScanningResult) => {
    if (done.current) return;
    const scan = readQr(navigation, data);
    if (!scan) {
      setNotCnas(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setNotCnas(false), NOT_CNAS_MS);
      return;
    }
    done.current = true;
    onScan(scan);
  };

  const blocked = permission && !permission.granted;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.screen}>
        {permission?.granted && (
          <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={scanned} />
        )}
        <View style={[styles.top, { paddingTop: insets.top + space.md }]}>
          <IconButton icon="close" label="Close the scanner" size={26} color={colors.white} dark onPress={onClose} />
          <Text style={styles.title}>Scan a TCC NAV QR code</Text>
        </View>

        {blocked ? (
          <View style={styles.blocked}>
            <Text style={styles.blockedText}>TCC NAV needs the camera to read the QR codes posted around campus.</Text>
            <Button title={permission.canAskAgain ? 'Allow camera' : 'Open settings'} variant="gold" onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())} />
          </View>
        ) : (
          <View style={styles.frame} pointerEvents="none">
            <View style={[styles.corner, styles.tl]} />
            <View style={[styles.corner, styles.tr]} />
            <View style={[styles.corner, styles.bl]} />
            <View style={[styles.corner, styles.br]} />
          </View>
        )}

        <View style={[styles.bottom, { paddingBottom: insets.bottom + space.lg }]}>
          <Text style={[styles.hint, notCnas && styles.warn]} accessibilityLiveRegion="polite">
            {notCnas ? 'That code isn’t a TCC NAV place. Look for the QR codes on the TCC NAV signs.' : hint}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const CORNER = 34;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000', justifyContent: 'space-between' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.sm, paddingBottom: space.sm, backgroundColor: 'rgba(0,0,0,0.45)' },
  title: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, color: colors.white },
  frame: { alignSelf: 'center', width: 250, height: 250 },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: colors.amber },
  tl: { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 14 },
  tr: { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 14 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 14 },
  br: { bottom: 0, right: 0, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 14 },
  bottom: { paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: 'rgba(0,0,0,0.45)' },
  hint: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24, color: colors.white, textAlign: 'center' },
  warn: { color: colors.advisory },
  blocked: { paddingHorizontal: space.xl, gap: space.md },
  blockedText: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 25, color: colors.white, textAlign: 'center' },
});
