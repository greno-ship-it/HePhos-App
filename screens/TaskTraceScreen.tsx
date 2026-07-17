// Task-trace debug view (INSTRUMENT-001, build 9). Dumb list of the last 50 task_trace rows,
// newest first. No styling effort — it exists to be READ ALOUD over the phone (Geoffrey has no
// Mac). Reachable from the home "+" chooser → "Diagnostics — task trace".

import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { readRecentTraces, type TaskTraceRow } from '../lib/taskTrace';

interface Props {
  onBack: () => void;
}

function fmtRow(r: TaskTraceRow): string {
  const kc = r.keychain_ok == null ? '—' : r.keychain_ok ? 'OK' : 'THREW';
  const clk = r.clocked_in == null ? '—' : r.clocked_in ? 'in' : 'out';
  const n = r.n_locations == null ? '—' : String(r.n_locations);
  return `${r.ts}\n  n=${n}  keychain=${kc}  clocked=${clk}\n  ${r.note ?? ''}`;
}

export function TaskTraceScreen({ onBack }: Props) {
  const [rows, setRows] = useState<TaskTraceRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await readRecentTraces(50);
    setRows(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Text style={s.back}>‹ Back</Text>
        </Pressable>
        <Text style={s.title}>Task Trace · last 50</Text>
        <Pressable onPress={load} hitSlop={12}>
          <Text style={s.refresh}>Refresh</Text>
        </Pressable>
      </View>

      <ScrollView style={s.list} contentContainerStyle={s.listContent}>
        {loading ? (
          <Text style={s.muted}>Loading…</Text>
        ) : rows.length === 0 ? (
          <Text style={s.muted}>No task_trace rows yet. (The task hasn&apos;t fired since this build installed.)</Text>
        ) : (
          rows.map((r) => (
            <Text key={r.id} style={s.row} selectable>
              {fmtRow(r)}
            </Text>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0a0a' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  back: { color: '#c9a063', fontSize: 15 },
  title: { color: '#e8e8e8', fontSize: 14, fontWeight: '700', letterSpacing: 0.5 },
  refresh: { color: '#c9a063', fontSize: 14 },
  list: { flex: 1 },
  listContent: { padding: 14 },
  muted: { color: '#666', fontSize: 13 },
  row: {
    color: '#cfcfcf',
    fontSize: 12,
    fontFamily: 'Courier',
    marginBottom: 12,
    lineHeight: 17,
  },
});
