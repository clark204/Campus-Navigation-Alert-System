import type { DocumentPickerAsset } from 'expo-document-picker';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius, type } from '@/theme';
import { Button } from './ui';

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** The one thing to give: the COR as a PDF (registration and "Import from COR"). */
export function CorDrop({ file, busy, error, onPick }: { file: DocumentPickerAsset | null; busy?: boolean; error?: string; onPick: () => void }) {
  return (
    <View style={styles.wrap}>
      <View style={[styles.drop, !!error && styles.wrong]}>
        <View style={styles.paper}>
          <Text style={styles.paperTitle} allowFontScaling={false}>
            COR
          </Text>
          <View style={styles.line} />
          <View style={[styles.line, { width: '70%' }]} />
          <View style={styles.line} />
          <View style={[styles.line, { width: '50%', backgroundColor: colors.amber }]} />
        </View>
        <View style={styles.words}>
          <Text style={[type.row, styles.center]} numberOfLines={2}>
            {file ? file.name : 'Certificate of Registration'}
          </Text>
          <Text style={[type.small, styles.center]}>{file ? (file.size ? size(file.size) : 'PDF') : 'The PDF you downloaded, up to 5 MB'}</Text>
        </View>
        {file ? (
          <Button title="Choose a different file" variant="link" center disabled={busy} onPress={onPick} />
        ) : (
          <View style={styles.button}>
            <Button title="Choose the PDF" icon="upload" onPress={onPick} />
          </View>
        )}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  drop: { alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 24, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.dots, borderRadius: radius.lg, backgroundColor: colors.surface },
  wrong: { borderColor: colors.error },
  paper: { width: 74, height: 94, paddingHorizontal: 10, paddingVertical: 12, gap: 7, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: 6, borderTopRightRadius: 20, backgroundColor: colors.white },
  paperTitle: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 17, color: colors.primary },
  line: { height: 4, borderRadius: 2, backgroundColor: colors.road },
  words: { alignSelf: 'stretch' },
  center: { textAlign: 'center' },
  button: { alignSelf: 'stretch' },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error },
});
