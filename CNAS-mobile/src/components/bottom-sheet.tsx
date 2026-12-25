import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, space, type } from '@/theme';

/** A question or a short text over the page: the page goes dark, and a white sheet comes up from the bottom. */
export function BottomSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* "padding": the window doesn't get smaller for the keyboard (KEYBOARD_BEHAVIOR in ui.tsx). */}
      <KeyboardAvoidingView behavior="padding" style={styles.shade}>
        <Pressable style={styles.away} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: 18 + insets.bottom }]} accessibilityViewIsModal>
          <View style={styles.grip} />
          <Text style={type.heading} accessibilityRole="header">
            {title}
          </Text>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(33,12,17,0.6)' },
  away: { flex: 1, minHeight: 60 },
  sheet: { flexShrink: 1, gap: 16, paddingHorizontal: space.lg, paddingTop: 10, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, backgroundColor: colors.surface },
  grip: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.inputBorder },
  scroll: { flexGrow: 0 },
  content: { gap: 16 },
});
