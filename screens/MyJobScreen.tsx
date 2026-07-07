// MyJob — stub (P1.1). Renders the depth-shaped job packet already cached in the
// Work Packet: scope (price bytes only if the caller's depth carries them), the
// depth-shaped client card, and the scheduled team. P1.2 replaces this with the
// live /projects/{id}/field-context envelope (tasks, blockers, questions, protocol).
//
// It reads ONLY what the server already shaped — the floor never receives price or
// contact bytes it isn't entitled to, so this screen can't leak them.

import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { JobPacket, ScheduleEntry } from '../lib/packet';

interface Props {
  job: JobPacket;
  entry?: ScheduleEntry | null;
  onBack: () => void;
}

function money(v: number | null | undefined): string {
  if (v == null) return '—';
  return `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function MyJobScreen({ job, entry, onBack }: Props) {
  const card = job.client_card;
  const scope = job.scope;
  const hasPrice = scope.contract_value != null || scope.contract_type != null;

  return (
    <View style={s.root}>
      <View style={s.topBar}>
        <Pressable style={s.backBtn} onPress={onBack} hitSlop={12}>
          <Text style={s.backText}>‹ Home</Text>
        </Pressable>
        <Text style={s.stub}>MY JOB</Text>
      </View>

      <ScrollView contentContainerStyle={s.body}>
        {/* Identity */}
        <Text style={s.jobName}>{job.name ?? 'Untitled project'}</Text>
        {job.project_number ? <Text style={s.projNo}>#{job.project_number}</Text> : null}
        {entry?.start_datetime ? (
          <Text style={s.when}>
            {new Date(entry.start_datetime).toLocaleString([], {
              weekday: 'short', month: 'short', day: 'numeric',
              hour: 'numeric', minute: '2-digit',
            })}
          </Text>
        ) : null}

        {/* Scope */}
        <View style={s.panel}>
          <Text style={s.panelLabel}>Scope</Text>
          <Text style={s.scopeDesc}>{scope.description ?? 'No scope description.'}</Text>
          {hasPrice ? (
            <View style={s.priceRow}>
              <Text style={s.priceVal}>{money(scope.contract_value)}</Text>
              {scope.contract_type ? <Text style={s.priceType}>{scope.contract_type}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* Client card */}
        {card ? (
          <View style={s.panel}>
            <Text style={s.panelLabel}>Client</Text>
            {card.name ? <Text style={s.clientName}>{card.name}</Text> : null}
            {card.address ? (
              <Text style={s.clientLine}>
                {[card.address, card.city, card.state].filter(Boolean).join(', ')}
              </Text>
            ) : null}
            {card.phone ? <Text style={s.clientLine}>{card.phone}</Text> : null}
            {card.email ? <Text style={s.clientLine}>{card.email}</Text> : null}
          </View>
        ) : null}

        {/* Team */}
        {job.team.length > 0 ? (
          <View style={s.panel}>
            <Text style={s.panelLabel}>Team</Text>
            {job.team.map((m) => (
              <View key={m.employee_id} style={s.teamRow}>
                <Text style={s.teamName}>{m.name ?? '—'}</Text>
                {m.position ? <Text style={s.teamPos}>{m.position}</Text> : null}
              </View>
            ))}
          </View>
        ) : null}

        {/* Site protocol — placeholder until P1.2 wires property protocol in */}
        <View style={[s.panel, s.panelMuted]}>
          <Text style={s.panelLabel}>Site protocol</Text>
          <Text style={s.deferred}>
            {job.site_protocol
              ? String(job.site_protocol)
              : 'No site protocol on file yet.'}
          </Text>
        </View>

        <Text style={s.footerNote}>
          Tasks, blockers and questions arrive with the field context in P1.2.
        </Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0a0a' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#141414',
  },
  backBtn: { paddingVertical: 4, paddingRight: 8 },
  backText: { color: '#4ea1ff', fontSize: 15 },
  stub: { fontSize: 10, fontWeight: '700', color: '#c9a063', letterSpacing: 3 },
  body: { padding: 20, paddingBottom: 48 },
  jobName: { fontSize: 24, fontWeight: '700', color: '#e8e8e8', letterSpacing: 0.2 },
  projNo: { fontSize: 12, color: '#555', marginTop: 3 },
  when: { fontSize: 13, color: '#4ea1ff', marginTop: 8 },
  panel: {
    backgroundColor: '#0e0e0e',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 14,
    padding: 16,
    marginTop: 16,
  },
  panelMuted: { opacity: 0.75 },
  panelLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#555',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  scopeDesc: { fontSize: 15, color: '#cfcfcf', lineHeight: 22 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 12, gap: 10 },
  priceVal: { fontSize: 20, fontWeight: '700', color: '#c9a063' },
  priceType: { fontSize: 12, color: '#666', textTransform: 'uppercase', letterSpacing: 1 },
  clientName: { fontSize: 17, fontWeight: '600', color: '#e8e8e8', marginBottom: 4 },
  clientLine: { fontSize: 14, color: '#888', lineHeight: 21 },
  teamRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#161616',
  },
  teamName: { fontSize: 15, color: '#cfcfcf' },
  teamPos: { fontSize: 11, color: '#555', letterSpacing: 1, textTransform: 'uppercase' },
  deferred: { fontSize: 13, color: '#555', lineHeight: 20 },
  footerNote: { fontSize: 12, color: '#3a3a3a', marginTop: 24, textAlign: 'center', lineHeight: 18 },
});
