// Incident / near-miss reporting (P1.4c). Any worker can file from the field; a report
// escalates to the owner via a critical push. Report form + the caller's recent reports.
// Requires connectivity (safety escalation must reach the server); offline fails honestly.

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
import { fetchIncidents, reportIncident } from '../lib/selfService';
import type { Incident } from '../lib/selfService';

interface Props {
  projectId?: string | null;
  onBack: () => void;
}

type Kind = 'incident' | 'near_miss';
type Severity = 'low' | 'medium' | 'high' | 'critical';
const SEVERITIES: Severity[] = ['low', 'medium', 'high', 'critical'];
const SEV_COLOR: Record<string, string> = {
  low: '#5db55d', medium: '#c9a063', high: '#e0803a', critical: '#e05555',
};

export function IncidentScreen({ projectId, onBack }: Props) {
  const [kind, setKind] = useState<Kind>('incident');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [mine, setMine] = useState<Incident[]>([]);

  async function loadMine() {
    try {
      setMine((await fetchIncidents()).incidents);
    } catch {
      /* offline — leave list as-is */
    }
  }

  useEffect(() => {
    loadMine();
  }, []);

  async function submit() {
    const d = description.trim();
    if (!d || busy) return;
    setBusy(true);
    setError('');
    try {
      await reportIncident({ description: d, kind, severity, project_id: projectId ?? null,
        location: location.trim() || undefined });
      setDone(true);
      setDescription('');
      setLocation('');
      await loadMine();
      setTimeout(() => setDone(false), 1400);
    } catch (e) {
      setError(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : e instanceof Error ? e.message : 'Could not report.',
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
        <Text style={s.title}>REPORT</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {/* kind */}
        <View style={s.segRow}>
          {(['incident', 'near_miss'] as Kind[]).map((k) => (
            <Pressable key={k} style={[s.seg, kind === k && s.segActive]} onPress={() => setKind(k)}>
              <Text style={[s.segText, kind === k && s.segTextActive]}>
                {k === 'incident' ? 'Incident' : 'Near-miss'}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* severity */}
        <Text style={s.label}>Severity</Text>
        <View style={s.sevRow}>
          {SEVERITIES.map((sv) => (
            <Pressable
              key={sv}
              style={[s.sevChip, severity === sv && { borderColor: SEV_COLOR[sv], backgroundColor: '#140d06' }]}
              onPress={() => setSeverity(sv)}
            >
              <Text style={[s.sevText, severity === sv && { color: SEV_COLOR[sv], fontWeight: '700' }]}>{sv}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={s.label}>What happened?</Text>
        <TextInput
          style={[s.input, s.multiline]}
          value={description}
          onChangeText={setDescription}
          placeholder="Describe the incident or hazard…"
          placeholderTextColor="#444"
          multiline
        />
        <TextInput
          style={s.input}
          value={location}
          onChangeText={setLocation}
          placeholder="Location (optional)"
          placeholderTextColor="#444"
        />

        {error ? <Text style={s.error}>{error}</Text> : null}

        <Pressable
          style={[s.submit, (!description.trim() || busy) && s.submitDisabled]}
          onPress={submit}
          disabled={!description.trim() || busy}
        >
          {busy ? <ActivityIndicator color="#0a0a0a" />
            : done ? <Text style={s.submitText}>✓ Reported</Text>
            : <Text style={s.submitText}>Report</Text>}
        </Pressable>

        {mine.length > 0 ? (
          <>
            <Text style={[s.label, { marginTop: 28 }]}>Your recent reports</Text>
            {mine.slice(0, 12).map((i) => (
              <View key={i.id} style={s.card}>
                <View style={s.cardHead}>
                  <Text style={[s.cardKind, { color: SEV_COLOR[i.severity] ?? '#888' }]}>
                    {i.kind === 'near_miss' ? 'Near-miss' : 'Incident'} · {i.severity}
                  </Text>
                  <Text style={s.cardStatus}>{i.status}</Text>
                </View>
                <Text style={s.cardBody} numberOfLines={2}>{i.description}</Text>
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
  title: { fontSize: 10, fontWeight: '700', color: '#e05555', letterSpacing: 3 },
  body: { padding: 20, paddingBottom: 48 },
  segRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  seg: {
    flex: 1, alignItems: 'center', paddingVertical: 11,
    borderRadius: 10, borderWidth: 1, borderColor: '#242424', backgroundColor: '#0e0e0e',
  },
  segActive: { borderColor: '#e05555', backgroundColor: '#160b0b' },
  segText: { color: '#777', fontSize: 14 },
  segTextActive: { color: '#e05555', fontWeight: '700' },
  label: { fontSize: 10, color: '#555', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 10 },
  sevRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  sevChip: {
    flex: 1, alignItems: 'center', paddingVertical: 8,
    borderRadius: 8, borderWidth: 1, borderColor: '#242424', backgroundColor: '#0e0e0e',
  },
  sevText: { color: '#777', fontSize: 12, textTransform: 'capitalize' },
  input: {
    backgroundColor: '#0e0e0e', borderWidth: 1, borderColor: '#242424', borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12, color: '#e8e8e8', fontSize: 15, marginBottom: 12,
  },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  error: { color: '#e05555', fontSize: 13, marginBottom: 8 },
  submit: {
    backgroundColor: '#e05555', borderRadius: 12, height: 52,
    alignItems: 'center', justifyContent: 'center', marginTop: 6,
  },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: '#0a0a0a', fontWeight: '800', fontSize: 15, letterSpacing: 1 },
  card: {
    backgroundColor: '#0e0e0e', borderWidth: 1, borderColor: '#1a1a1a',
    borderRadius: 12, padding: 14, marginBottom: 10,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  cardKind: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  cardStatus: { fontSize: 11, color: '#555', textTransform: 'uppercase', letterSpacing: 1 },
  cardBody: { fontSize: 14, color: '#bfbfbf', lineHeight: 20 },
});
