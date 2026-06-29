import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AuthError, authedFetch } from '../../lib/api';
import { EquipmentSection } from './EquipmentSection';

// ── Types ─────────────────────────────────────────────────────────────────────

type LoadState = 'loading' | 'no_employee' | 'clocked_out' | 'clocked_in' | 'error';
type ProSection = 'time' | 'equipment';

interface Employee {
  employee_id: string;
  full_name: string;
  position: string | null;
}

interface ActiveEntry {
  id: string;
  clock_in: string;  // ISO 8601
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtElapsed(clockInIso: string): string {
  const totalMins = Math.max(0, Math.floor((Date.now() - new Date(clockInIso).getTime()) / 60_000));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return h === 0 ? `${m}m` : `${h}h ${m.toString().padStart(2, '0')}m`;
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function fmtDuration(minutes: number | null): string {
  if (minutes == null || minutes < 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m}m` : `${h}h ${m.toString().padStart(2, '0')}m`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ProScreen() {
  const [loadState, setLoadState]       = useState<LoadState>('loading');
  const [employee, setEmployee]         = useState<Employee | null>(null);
  const [activeEntry, setActiveEntry]   = useState<ActiveEntry | null>(null);
  const [lastDuration, setLastDuration] = useState<number | null>(null);
  const [section, setSection]           = useState<ProSection>('time');
  const [actionBusy, setActionBusy]     = useState(false);
  const [errorMsg, setErrorMsg]         = useState('');
  const [actionError, setActionError]   = useState('');
  const [elapsed, setElapsed]           = useState('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Initial load ────────────────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      try {
        const whoamiRes = await authedFetch('/whoami');
        if (!whoamiRes.ok) {
          setErrorMsg(`Identity check failed (${whoamiRes.status})`);
          setLoadState('error');
          return;
        }
        const whoami = await whoamiRes.json();
        const emp = whoami.hephos_employee as Employee | null;
        if (!emp) {
          setLoadState('no_employee');
          return;
        }
        setEmployee(emp);

        const activeRes = await authedFetch(`/time-entries/active?employee_id=${emp.employee_id}`);
        if (!activeRes.ok) {
          // Non-fatal — treat as no active entry; backend will 409 if they try to double-clock-in
          setLoadState('clocked_out');
          return;
        }
        const { active_entry } = await activeRes.json() as { active_entry: ActiveEntry | null };
        if (active_entry) {
          setActiveEntry(active_entry);
          setLoadState('clocked_in');
        } else {
          setLoadState('clocked_out');
        }
      } catch (e) {
        setErrorMsg(
          e instanceof AuthError
            ? 'Session expired. Use the menu to sign out and back in.'
            : e instanceof Error ? e.message : 'Network error'
        );
        setLoadState('error');
      }
    }
    load();
  }, []);

  // ── Elapsed timer ───────────────────────────────────────────────────────────

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (loadState === 'clocked_in' && activeEntry) {
      setElapsed(fmtElapsed(activeEntry.clock_in));
      timerRef.current = setInterval(
        () => setElapsed(fmtElapsed(activeEntry.clock_in)),
        30_000,
      );
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [loadState, activeEntry]);

  // ── Clock in ────────────────────────────────────────────────────────────────

  async function handleClockIn() {
    setActionBusy(true);
    setActionError('');
    try {
      // Backend derives employee_id from the Arbor token — no body required
      const res = await authedFetch('/time-entries/clock-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as Record<string, unknown>;
        setActionError(String(body.detail ?? `Clock-in failed (${res.status})`));
        return;
      }
      const entry = await res.json() as ActiveEntry;
      setLastDuration(null);
      setActiveEntry(entry);
      setLoadState('clocked_in');
    } catch (e) {
      setActionError(
        e instanceof AuthError ? 'Session expired. Please sign out and back in.'
        : e instanceof Error ? e.message : 'Network error'
      );
    } finally {
      setActionBusy(false);
    }
  }

  // ── Clock out ───────────────────────────────────────────────────────────────

  async function handleClockOut() {
    if (!activeEntry) return;
    setActionBusy(true);
    setActionError('');
    try {
      const res = await authedFetch(`/time-entries/${activeEntry.id}/clock-out`, {
        method: 'POST',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as Record<string, unknown>;
        setActionError(String(body.detail ?? `Clock-out failed (${res.status})`));
        return;
      }
      const completed = await res.json() as { duration_minutes: number | null };
      setLastDuration(completed.duration_minutes);
      setActiveEntry(null);
      setLoadState('clocked_out');
    } catch (e) {
      setActionError(
        e instanceof AuthError ? 'Session expired. Please sign out and back in.'
        : e instanceof Error ? e.message : 'Network error'
      );
    } finally {
      setActionBusy(false);
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  if (loadState === 'loading') {
    return (
      <View style={s.centered}>
        <ActivityIndicator color="#c9a063" size="large" />
        <Text style={s.loadingLabel}>Loading…</Text>
      </View>
    );
  }

  if (loadState === 'error') {
    return (
      <View style={s.centered}>
        <Text style={s.proLabel}>PRO</Text>
        <Text style={s.errorText}>{errorMsg}</Text>
      </View>
    );
  }

  if (loadState === 'no_employee') {
    return (
      <View style={s.centered}>
        <Text style={s.proLabel}>PRO</Text>
        <Text style={s.notSetupTitle}>Not set up as an employee</Text>
        <Text style={s.notSetupBody}>
          This account doesn't have a linked employee record in HePhos.{'\n'}
          Contact your administrator to get set up.
        </Text>
      </View>
    );
  }

  const emp = employee!;
  const isClockedIn = loadState === 'clocked_in';

  return (
    <View style={s.root}>

      {/* Identity strip */}
      <View style={s.identity}>
        <Text style={s.proLabel}>PRO</Text>
        <Text style={s.empName}>{emp.full_name}</Text>
        {emp.position ? <Text style={s.empPosition}>{emp.position}</Text> : null}
      </View>

      {/* Section tab bar */}
      <View style={s.sectionTabs}>
        {(['time', 'equipment'] as ProSection[]).map(sec => (
          <Pressable
            key={sec}
            style={[s.sectionTab, section === sec && s.sectionTabActive]}
            onPress={() => setSection(sec)}
          >
            <Text style={[s.sectionTabText, section === sec && s.sectionTabTextActive]}>
              {sec === 'time' ? 'Clock' : 'Equipment'}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Equipment section */}
      {section === 'equipment' && (
        <EquipmentSection employee={emp} isClockedIn={isClockedIn} />
      )}

      {/* Clock area */}
      {section === 'time' && (
      <View style={s.clockArea}>

        {isClockedIn && activeEntry ? (
          <>
            <Text style={[s.statusLabel, s.statusLabelIn]}>CLOCKED IN</Text>
            <Text style={s.clockedSince}>Since {fmtTime(activeEntry.clock_in)}</Text>
            <Text style={s.elapsed}>{elapsed}</Text>
            <Pressable
              style={[s.btn, s.btnOut, actionBusy && s.btnDisabled]}
              onPress={handleClockOut}
              disabled={actionBusy}
            >
              {actionBusy
                ? <ActivityIndicator color="#e05555" />
                : <Text style={s.btnOutText}>CLOCK OUT</Text>
              }
            </Pressable>
          </>
        ) : (
          <>
            <Text style={s.statusLabel}>NOT CLOCKED IN</Text>
            {lastDuration != null && (
              <Text style={s.lastDuration}>Last session: {fmtDuration(lastDuration)}</Text>
            )}
            <Pressable
              style={[s.btn, s.btnIn, actionBusy && s.btnDisabled]}
              onPress={handleClockIn}
              disabled={actionBusy}
            >
              {actionBusy
                ? <ActivityIndicator color="#0a0a0a" />
                : <Text style={s.btnInText}>CLOCK IN</Text>
              }
            </Pressable>
          </>
        )}

        {actionError ? (
          <View style={s.actionErrCard}>
            <Text style={s.actionErrText}>{actionError}</Text>
          </View>
        ) : null}

      </View>
      )}

    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  // ── Shared states ──────────────────────────────────────────────────────────
  centered: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  loadingLabel: { color: '#555', fontSize: 13, marginTop: 14, letterSpacing: 0.5 },
  errorText:    { color: '#c0392b', fontSize: 14, textAlign: 'center', lineHeight: 22 },
  proLabel: {
    fontSize: 10, fontWeight: '700', color: '#c9a063',
    letterSpacing: 3, textTransform: 'uppercase', marginBottom: 10,
  },

  // ── No-employee state ──────────────────────────────────────────────────────
  notSetupTitle: {
    fontSize: 18, fontWeight: '600', color: '#888',
    textAlign: 'center', marginBottom: 12,
  },
  notSetupBody: {
    fontSize: 14, color: '#444', textAlign: 'center', lineHeight: 22,
  },

  // ── Active shell ───────────────────────────────────────────────────────────
  root: { flex: 1, backgroundColor: '#0a0a0a' },

  // Identity strip
  identity: {
    alignItems: 'center',
    paddingTop: 36,
    paddingBottom: 24,
    paddingHorizontal: 28,
    borderBottomWidth: 1,
    borderBottomColor: '#141414',
  },
  empName: {
    fontSize: 26, fontWeight: '700', color: '#e8e8e8',
    letterSpacing: 0.2, marginBottom: 5,
  },
  empPosition: {
    fontSize: 11, color: '#555',
    letterSpacing: 1.5, textTransform: 'uppercase',
  },

  // Section tab bar
  sectionTabs: {
    flexDirection: 'row',
    borderBottomWidth: 1, borderBottomColor: '#141414',
  },
  sectionTab: {
    flex: 1, paddingVertical: 13, alignItems: 'center',
    borderBottomWidth: 2, borderBottomColor: 'transparent',
  },
  sectionTabActive:     { borderBottomColor: '#c9a063' },
  sectionTabText:       { fontSize: 11, color: '#3a3a3a', letterSpacing: 1, fontWeight: '700', textTransform: 'uppercase' },
  sectionTabTextActive: { color: '#c9a063' },

  // Clock area — centred, full remaining height
  clockArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  statusLabel: {
    fontSize: 11, fontWeight: '700', color: '#3a3a3a',
    letterSpacing: 2, textTransform: 'uppercase',
  },
  statusLabelIn: { color: '#c9a063' },

  clockedSince: { fontSize: 16, color: '#777', letterSpacing: 0.3 },

  elapsed: {
    fontSize: 58, fontWeight: '200',
    color: '#e8e8e8', letterSpacing: -1,
    marginBottom: 6,
  },

  lastDuration: { fontSize: 13, color: '#444' },

  // Buttons — big tap targets
  btn: {
    width: '100%',
    maxWidth: 300,
    height: 68,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  btnIn:  { backgroundColor: '#c9a063' },
  btnOut: { backgroundColor: '#140808', borderWidth: 1, borderColor: '#3d1a1a' },
  btnDisabled: { opacity: 0.45 },

  btnInText: {
    fontSize: 16, fontWeight: '800',
    color: '#0a0a0a', letterSpacing: 2.5,
  },
  btnOutText: {
    fontSize: 16, fontWeight: '800',
    color: '#e05555', letterSpacing: 2.5,
  },

  // Action error
  actionErrCard: {
    width: '100%', maxWidth: 300,
    backgroundColor: '#140606',
    borderWidth: 1, borderColor: '#3d1a1a',
    borderRadius: 10, padding: 12, marginTop: 4,
  },
  actionErrText: { color: '#e05555', fontSize: 13, textAlign: 'center' },
});
