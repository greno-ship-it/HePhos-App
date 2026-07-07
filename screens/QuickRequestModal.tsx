// Quick work request (P1.3) — the global "+" action. Minimum-field create against
// POST /work-requests (title is the only required field). A fast way for the floor to
// flag "we need someone / something" without leaving the job. Requires connectivity.

import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AuthError } from '../lib/api';
import { createWorkRequest } from '../lib/proMedia';

type Priority = 'low' | 'normal' | 'high' | 'urgent';
const PRIORITIES: Priority[] = ['low', 'normal', 'high', 'urgent'];

interface Props {
  visible: boolean;
  onClose: () => void;
}

export function QuickRequestModal({ visible, onClose }: Props) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  function reset() {
    setTitle('');
    setDescription('');
    setPriority('normal');
    setError('');
    setDone(false);
  }

  function close() {
    reset();
    onClose();
  }

  async function submit() {
    const t = title.trim();
    if (!t || busy) return;
    setBusy(true);
    setError('');
    try {
      await createWorkRequest(t, {
        description: description.trim() || undefined,
        priority,
      });
      setDone(true);
      setTimeout(close, 900);
    } catch (e) {
      setError(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : e instanceof Error ? e.message : 'Could not send request.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={s.overlay} onPress={close}>
        <Pressable style={s.sheet} onPress={() => {}}>
          {done ? (
            <View style={s.doneWrap}>
              <Text style={s.doneMark}>✓</Text>
              <Text style={s.doneText}>Request sent</Text>
            </View>
          ) : (
            <>
              <Text style={s.heading}>Quick work request</Text>

              <TextInput
                style={s.input}
                value={title}
                onChangeText={setTitle}
                placeholder="What do you need? (required)"
                placeholderTextColor="#444"
              />
              <TextInput
                style={[s.input, s.multiline]}
                value={description}
                onChangeText={setDescription}
                placeholder="Any detail…"
                placeholderTextColor="#444"
                multiline
              />

              <Text style={s.priorityLabel}>Priority</Text>
              <View style={s.priorityRow}>
                {PRIORITIES.map((p) => (
                  <Pressable
                    key={p}
                    style={[s.priorityChip, priority === p && s.priorityChipActive]}
                    onPress={() => setPriority(p)}
                  >
                    <Text style={[s.priorityText, priority === p && s.priorityTextActive]}>
                      {p}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {error ? <Text style={s.error}>{error}</Text> : null}

              <Pressable
                style={[s.submitBtn, (!title.trim() || busy) && s.submitDisabled]}
                onPress={submit}
                disabled={!title.trim() || busy}
              >
                {busy ? <ActivityIndicator color="#0a0a0a" /> : <Text style={s.submitText}>Send request</Text>}
              </Pressable>
              <Pressable style={s.cancelBtn} onPress={close}>
                <Text style={s.cancelText}>Cancel</Text>
              </Pressable>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#111',
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#222',
    padding: 24, paddingBottom: 40,
  },
  heading: { fontSize: 18, fontWeight: '700', color: '#e8e8e8', marginBottom: 18 },
  input: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1, borderColor: '#242424', borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12,
    color: '#e8e8e8', fontSize: 15, marginBottom: 12,
  },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  priorityLabel: {
    fontSize: 10, color: '#555', letterSpacing: 1.5,
    textTransform: 'uppercase', marginBottom: 8, marginTop: 2,
  },
  priorityRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  priorityChip: {
    flex: 1, alignItems: 'center', paddingVertical: 9,
    borderRadius: 9, borderWidth: 1, borderColor: '#242424', backgroundColor: '#0e0e0e',
  },
  priorityChipActive: { borderColor: '#c9a063', backgroundColor: '#1a1206' },
  priorityText: { fontSize: 12, color: '#777', textTransform: 'capitalize' },
  priorityTextActive: { color: '#c9a063', fontWeight: '700' },
  error: { color: '#e05555', fontSize: 13, marginTop: 8, marginBottom: 4 },
  submitBtn: {
    backgroundColor: '#c9a063', borderRadius: 12,
    height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 14,
  },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: '#0a0a0a', fontWeight: '800', fontSize: 15, letterSpacing: 1 },
  cancelBtn: { alignItems: 'center', paddingVertical: 14, marginTop: 4 },
  cancelText: { color: '#555', fontSize: 14 },
  doneWrap: { alignItems: 'center', paddingVertical: 30 },
  doneMark: { color: '#5db55d', fontSize: 44, marginBottom: 10 },
  doneText: { color: '#e8e8e8', fontSize: 16 },
});
