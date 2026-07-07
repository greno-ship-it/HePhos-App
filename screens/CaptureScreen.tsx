// Capture (P1.3) — camera shell that queues photos offline-first.
//
// Every shot is stamped with a client_key (idempotency) + captured_at and enqueued to
// the local expo-sqlite queue BEFORE any network touch, then a best-effort drain runs.
// Captures survive no-network windows and app restarts; the pending badge shows what
// still needs to upload. Real camera capture requires a dev build (HUMAN_ACTION) — in
// Expo Go / without permission this shows an honest fallback.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { enqueueCapture, pendingCount, processQueue } from '../lib/captureQueue';
import { captureStore } from '../lib/captureStore';
import { uploadCapture } from '../lib/proMedia';

// value must match the media_assets.category enum; label is the field-friendly name.
const CATEGORIES: { label: string; value: string }[] = [
  { label: 'Progress', value: 'progress' },
  { label: 'Cover', value: 'cover' },
  { label: 'Before/After', value: 'before_after' },
  { label: 'Issue', value: 'issue' },
  { label: 'Delivery', value: 'delivery' },
  { label: 'Safety', value: 'safety' },
  { label: 'Other', value: 'other' },
];

interface Props {
  projectId: string | null; // null = unfiled capture
  projectName?: string | null;
  // Optional subject to link captured media to (e.g. task evidence).
  subjectType?: string;
  subjectId?: string;
  onBack: () => void;
}

export function CaptureScreen({ projectId, projectName, subjectType, subjectId, onBack }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [category, setCategory] = useState(CATEGORIES[0].value);
  const [busy, setBusy] = useState(false);
  const [sessionCount, setSessionCount] = useState(0);
  const [pending, setPending] = useState(0);

  const refreshPending = useCallback(async () => {
    try {
      setPending(pendingCount(await captureStore.all()));
    } catch {
      /* store not ready — leave as-is */
    }
  }, []);

  useEffect(() => {
    refreshPending();
  }, [refreshPending]);

  async function drain() {
    try {
      await processQueue(captureStore, uploadCapture);
    } catch {
      /* offline / auth — items stay queued, badge reflects it */
    } finally {
      refreshPending();
    }
  }

  async function handleShutter() {
    if (busy) return;
    setBusy(true);
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 0.7 });
      if (!photo?.uri) return;
      await enqueueCapture(captureStore, {
        client_key: Crypto.randomUUID(),
        captured_at: new Date().toISOString(),
        project_id: projectId,
        local_uri: photo.uri,
        content_type: 'image/jpeg',
        category,
        subject_type: subjectType,
        subject_id: subjectId,
      });
      setSessionCount((n) => n + 1);
      await refreshPending();
      drain(); // best-effort, non-blocking
    } catch {
      /* capture failed (no camera in Expo Go) — surfaced via the fallback UI */
    } finally {
      setBusy(false);
    }
  }

  // ── Permission / fallback states ──────────────────────────────────────────────
  if (!permission) {
    return (
      <View style={s.centered}>
        <ActivityIndicator color="#c9a063" />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={s.centered}>
        <Text style={s.label}>CAPTURE</Text>
        <Text style={s.fallbackTitle}>Camera access needed</Text>
        <Text style={s.fallbackBody}>
          Grant camera permission to capture job photos.{'\n'}
          (Live camera requires a dev build of the app.)
        </Text>
        <Pressable style={s.primaryBtn} onPress={requestPermission}>
          <Text style={s.primaryBtnText}>Grant access</Text>
        </Pressable>
        <Pressable style={s.linkBtn} onPress={onBack}>
          <Text style={s.linkText}>Back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={s.root}>
      <CameraView ref={cameraRef} style={s.camera} facing="back" />

      {/* Top bar — safe-area aware so the close control clears the notch/Dynamic Island.
          A clearly visible close is the ONLY reliable way out of the live camera. */}
      <SafeAreaView style={s.topSafe}>
        <View style={s.topBar}>
          <Pressable
            style={s.closeBtn}
            onPress={onBack}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close camera"
          >
            <Text style={s.closeText}>✕ Close</Text>
          </Pressable>
          <Text style={s.jobName} numberOfLines={1}>
            {projectName ?? (projectId ? 'This job' : 'Unfiled')}
          </Text>
          {pending > 0 ? (
            <View style={s.badge}>
              <Text style={s.badgeText}>{pending}↑</Text>
            </View>
          ) : (
            <View style={{ width: 64 }} />
          )}
        </View>
      </SafeAreaView>

      {/* Category chips */}
      <View style={s.chipRow}>
        {CATEGORIES.map((c) => (
          <Pressable
            key={c.value}
            style={[s.chip, category === c.value && s.chipActive]}
            onPress={() => setCategory(c.value)}
          >
            <Text style={[s.chipText, category === c.value && s.chipTextActive]}>{c.label}</Text>
          </Pressable>
        ))}
      </View>

      {/* Shutter */}
      <View style={s.shutterArea}>
        {sessionCount > 0 ? (
          <Text style={s.sessionNote}>{sessionCount} captured this session</Text>
        ) : null}
        <Pressable style={[s.shutter, busy && s.shutterBusy]} onPress={handleShutter} disabled={busy}>
          {busy ? <ActivityIndicator color="#0a0a0a" /> : <View style={s.shutterInner} />}
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  camera: { ...StyleSheet.absoluteFillObject },
  centered: {
    flex: 1, backgroundColor: '#0a0a0a',
    alignItems: 'center', justifyContent: 'center', padding: 32,
  },
  label: {
    fontSize: 10, fontWeight: '700', color: '#c9a063',
    letterSpacing: 3, textTransform: 'uppercase', marginBottom: 12,
  },
  fallbackTitle: { fontSize: 18, fontWeight: '600', color: '#888', marginBottom: 10 },
  fallbackBody: { fontSize: 14, color: '#555', textAlign: 'center', lineHeight: 22, marginBottom: 24 },
  primaryBtn: {
    backgroundColor: '#c9a063', borderRadius: 12,
    paddingVertical: 12, paddingHorizontal: 28,
  },
  primaryBtnText: { color: '#0a0a0a', fontWeight: '800', fontSize: 14, letterSpacing: 1 },
  linkBtn: { marginTop: 18, padding: 8 },
  linkText: { color: '#4ea1ff', fontSize: 14 },

  topSafe: { paddingTop: 8 },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12,
  },
  // High-contrast pill so the exit is always visible over any camera image.
  closeBtn: {
    minWidth: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14,
  },
  closeText: { color: '#fff', fontSize: 15, fontWeight: '700', letterSpacing: 0.3 },
  jobName: { flex: 1, textAlign: 'center', color: '#fff', fontSize: 14, marginHorizontal: 12 },
  badge: {
    minWidth: 34, backgroundColor: 'rgba(201,160,99,0.9)',
    borderRadius: 12, paddingVertical: 3, paddingHorizontal: 8, alignItems: 'center',
  },
  badgeText: { color: '#0a0a0a', fontSize: 12, fontWeight: '800' },

  chipRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
    paddingHorizontal: 16, marginTop: 4,
  },
  chip: {
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12,
  },
  chipActive: { backgroundColor: '#c9a063', borderColor: '#c9a063' },
  chipText: { color: '#e8e8e8', fontSize: 12 },
  chipTextActive: { color: '#0a0a0a', fontWeight: '700' },

  shutterArea: {
    position: 'absolute', bottom: 44, left: 0, right: 0,
    alignItems: 'center', gap: 12,
  },
  sessionNote: {
    color: '#fff', fontSize: 13,
    backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12,
  },
  shutter: {
    width: 74, height: 74, borderRadius: 37,
    backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
    borderWidth: 4, borderColor: 'rgba(255,255,255,0.4)',
  },
  shutterBusy: { backgroundColor: '#c9a063' },
  shutterInner: {
    width: 60, height: 60, borderRadius: 30,
    backgroundColor: '#fff', borderWidth: 2, borderColor: '#0a0a0a',
  },
});
