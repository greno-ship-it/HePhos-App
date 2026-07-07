// Time off / PTO (P1.4c). Reuses the existing /team/leave/* stack: pick a leave type,
// pick dates, submit — the backend routes it to the accountable approver. Shows the
// caller's requests with status. Requires connectivity; offline fails honestly.

import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AuthError } from '../lib/api';
import { createLeaveRequest, fetchLeaveTypes, fetchMyLeave } from '../lib/selfService';
import type { LeaveRequest, LeaveType } from '../lib/selfService';

interface Props {
  employeeId: string;
  onBack: () => void;
}

const STATUS_COLOR: Record<string, string> = {
  pending: '#c9a063', approved: '#5db55d', denied: '#e05555', cancelled: '#666',
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function PTOScreen({ employeeId, onBack }: Props) {
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [start, setStart] = useState(today());
  const [end, setEnd] = useState(today());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [mine, setMine] = useState<LeaveRequest[]>([]);
  const [offline, setOffline] = useState(false);

  async function loadAll() {
    try {
      const [ts, reqs] = await Promise.all([fetchLeaveTypes(), fetchMyLeave(employeeId)]);
      setTypes(ts);
      if (ts.length && !typeId) setTypeId(ts[0].id);
      setMine(reqs);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit() {
    if (!typeId || busy) return;
    if (!DATE_RE.test(start) || !DATE_RE.test(end)) {
      setError('Dates must be YYYY-MM-DD.');
      return;
    }
    if (end < start) {
      setError('End date is before start date.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await createLeaveRequest({ employee_id: employeeId, leave_type_id: typeId,
        start_date: start, end_date: end, reason: reason.trim() || undefined });
      setDone(true);
      setReason('');
      await loadAll();
      setTimeout(() => setDone(false), 1400);
    } catch (e) {
      setError(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : e instanceof Error ? e.message : 'Could not submit request.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.root}>
      <View style={s.topBar}>
        <Pressable style={s.backBtn} onPress={onBack} hitSlop={12}>
          <Text style={s.backText}>‹ Home</Text>
        </Pressable>
        <Text style={s.title}>TIME OFF</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {offline ? <Text style={s.offline}>Reconnect to request time off.</Text> : null}

        {types.length > 0 ? (
          <>
            <Text style={s.label}>Type</Text>
            <View style={s.typeRow}>
              {types.map((t) => (
                <Pressable
                  key={t.id}
                  style={[s.typeChip, typeId === t.id && s.typeChipActive]}
                  onPress={() => setTypeId(t.id)}
                >
                  <Text style={[s.typeText, typeId === t.id && s.typeTextActive]}>{t.name}</Text>
                </Pressable>
              ))}
            </View>

            <View style={s.dateRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>Start</Text>
                <TextInput style={s.input} value={start} onChangeText={setStart}
                  placeholder="YYYY-MM-DD" placeholderTextColor="#444" autoCapitalize="none" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>End</Text>
                <TextInput style={s.input} value={end} onChangeText={setEnd}
                  placeholder="YYYY-MM-DD" placeholderTextColor="#444" autoCapitalize="none" />
              </View>
            </View>

            <Text style={s.label}>Reason (optional)</Text>
            <TextInput style={[s.input, s.multiline]} value={reason} onChangeText={setReason}
              placeholder="Anything the approver should know…" placeholderTextColor="#444" multiline />

            {error ? <Text style={s.error}>{error}</Text> : null}

            <Pressable style={[s.submit, busy && s.submitDisabled]} onPress={submit} disabled={busy}>
              {busy ? <ActivityIndicator color="#0a0a0a" />
                : done ? <Text style={s.submitText}>✓ Submitted</Text>
                : <Text style={s.submitText}>Request time off</Text>}
            </Pressable>
          </>
        ) : !offline ? (
          <ActivityIndicator color="#c9a063" style={{ marginTop: 30 }} />
        ) : null}

        {mine.length > 0 ? (
          <>
            <Text style={[s.label, { marginTop: 28 }]}>Your requests</Text>
            {mine.map((r) => (
              <View key={r.id} style={s.card}>
                <View style={s.cardHead}>
                  <Text style={s.cardType}>{r.type_name ?? r.leave_type_name ?? 'Leave'}</Text>
                  <Text style={[s.cardStatus, { color: STATUS_COLOR[r.status] ?? '#888' }]}>{r.status}</Text>
                </View>
                <Text style={s.cardDates}>{r.start_date} → {r.end_date}</Text>
                {r.reason ? <Text style={s.cardReason}>{r.reason}</Text> : null}
              </View>
            ))}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0a0a' },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#141414',
  },
  backBtn: { paddingVertical: 4, paddingRight: 8, width: 60 },
  backText: { color: '#4ea1ff', fontSize: 15 },
  title: { fontSize: 10, fontWeight: '700', color: '#c9a063', letterSpacing: 3 },
  body: { padding: 20, paddingBottom: 48 },
  offline: { color: '#555', fontSize: 14, marginBottom: 16 },
  label: { fontSize: 10, color: '#555', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 10 },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  typeChip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16,
    borderWidth: 1, borderColor: '#242424', backgroundColor: '#0e0e0e',
  },
  typeChipActive: { borderColor: '#c9a063', backgroundColor: '#1a1206' },
  typeText: { color: '#777', fontSize: 13 },
  typeTextActive: { color: '#c9a063', fontWeight: '700' },
  dateRow: { flexDirection: 'row', gap: 12 },
  input: {
    backgroundColor: '#0e0e0e', borderWidth: 1, borderColor: '#242424', borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12, color: '#e8e8e8', fontSize: 15, marginBottom: 12,
  },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  error: { color: '#e05555', fontSize: 13, marginBottom: 8 },
  submit: {
    backgroundColor: '#c9a063', borderRadius: 12, height: 52,
    alignItems: 'center', justifyContent: 'center', marginTop: 6,
  },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: '#0a0a0a', fontWeight: '800', fontSize: 15, letterSpacing: 1 },
  card: {
    backgroundColor: '#0e0e0e', borderWidth: 1, borderColor: '#1a1a1a',
    borderRadius: 12, padding: 14, marginBottom: 10,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  cardType: { fontSize: 14, fontWeight: '600', color: '#e0e0e0' },
  cardStatus: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  cardDates: { fontSize: 13, color: '#888' },
  cardReason: { fontSize: 13, color: '#666', marginTop: 4 },
});
