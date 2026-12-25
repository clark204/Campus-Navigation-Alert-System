import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { CorDrop } from '@/components/cor-drop';
import { Body, Button, Screen } from '@/components/ui';
import { api, ApiError, errorMessage, filePart } from '@/lib/api';
import { scheduleStore } from '@/lib/portal-data';
import type { ClassItem } from '@/lib/types';
import { useToast } from '@/lib/toasts';
import { type } from '@/theme';

// Same texts and limit as the web (portal/schedule-import-page, RegistrationService::COR_RULES).
const FILE_MESSAGE = 'Please upload your COR as a PDF file (up to 5 MB).';
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * "Import from COR" (students): POST /api/schedule/import. The COR is checked like at registration and must be the
 * student's own; it replaces the classes from an earlier COR and keeps the ones changed by hand. The server deletes the
 * PDF as soon as it has been read.
 */
export default function ScheduleImport() {
  const term = scheduleStore.get().data?.term ?? null;
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (result.canceled) return;
    const asset = result.assets[0];
    setFile(asset);
    setError(asset.size && asset.size > MAX_BYTES ? FILE_MESSAGE : null);
  };

  const upload = async () => {
    if (!file || (file.size !== undefined && file.size > MAX_BYTES)) {
      setError(FILE_MESSAGE);
      return;
    }
    const form = new FormData();
    form.append('cor', filePart(file, 'cor.pdf'));

    setBusy(true);
    setError(null);
    try {
      const result = await api<{ data: ClassItem[]; meta: { term: string | null }; message: string }>('/schedule/import', { method: 'POST', body: form, timeoutMs: 60000 });
      scheduleStore.set({ classes: result.data, term: result.meta.term });
      toast(result.message);
      router.back();
    } catch (failure) {
      setError(failure instanceof ApiError ? (failure.field('cor') ?? failure.message) : errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Import from COR" foot={<Button title="Import my classes" loadingTitle="Reading your COR…" loading={busy} disabled={!file} grow onPress={upload} />}>
      <Body muted>Your COR{term ? ` for ${term}` : ''} fills your whole week at once.</Body>
      <CorDrop file={file} busy={busy} error={error ?? undefined} onPick={pick} />
      <Text style={type.small}>Classes you added or changed yourself stay as they are. The classes from an earlier COR are replaced. The file is deleted after it is read.</Text>
    </Screen>
  );
}
