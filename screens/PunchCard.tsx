// PunchCard — Band 1 of the PRO home. Self-contained clock in/out that reuses
// /time-entries/active + clock-in/out, surfacing the scheduled job for context.
//
// Network-dependent by design: the punch is a live write, so when offline it shows
// an honest "unavailable" state rather than a stale button (offline doctrine —
// capture/writes pause honestly). Clock-in/out derive the employee from the Arbor
// token server-side; the active lookup needs the employee id from the packet.

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AuthError, authedFetch } from '../lib/api';
import { deviceTimeZone } from '../lib/deviceTz';
import { type StartMode } from '../lib/backgroundLocation';
import * as captureController from '../lib/captureController';
import { captureObservation, getOneShotFix } from '../lib/locationTracking';
import { traceLifecycle } from '../lib/taskTrace';

interface ActiveEntry {
  id: string;
  clock_in: string;          // ISO 8601
  project_id?: string | null; // null = clocked in as travel (no job)
}

type PunchState = 'loading' | 'clocked_out' | 'clocked_in' | 'offline' | 'error';

interface Props {
  employeeId: string;
  jobLabel?: string | null;   // e.g. today's scheduled job name, for context
  projectId?: string | null;  // today's scheduled project — attributes the punch to a job
}

function fmtElapsed(clockInIso: string): string {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(clockInIso).getTime()) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m}m` : `${h}h ${m.toString().padStart(2, '0')}m`;
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function PunchCard({ employeeId, jobLabel, projectId }: Props) {
  const [state, setState] = useState<PunchState>('loading');
  const [active, setActive] = useState<ActiveEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [elapsed, setElapsed] = useState('');
  // ★ Capture mode is READ from the app-level controller, never owned here. Seed from its current
  // value (persists across mounts) and re-render on changes via subscribe (below).
  const [captureMode, setCaptureModeState] = useState<StartMode | null>(captureController.getCaptureMode());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await authedFetch(`/time-entries/active?employee_id=${employeeId}`);
        if (cancelled) return;
        if (!res.ok) {
          setState('clocked_out');
          void captureController.setClockState(false, 'punch_load'); // reconcile: stop any stale task
          return;
        }
        const { active_entry } = (await res.json()) as { active_entry: ActiveEntry | null };
        if (cancelled) return;
        if (active_entry) {
          setActive(active_entry);
          setState('clocked_in');
          void captureController.setClockState(true, 'punch_load'); // app-load: arm if clocked in
        } else {
          setState('clocked_out');
          void captureController.setClockState(false, 'punch_load'); // app-load reconciliation (clock-gate)
        }
      } catch (e) {
        if (cancelled) return;
        // Network failure → the clock is simply unavailable offline (honest state).
        setState(e instanceof AuthError ? 'error' : 'offline');
        // ★ app-load reconciliation — UNKNOWN clock state ≠ clocked out. On a transient network
        // failure we must NOT stop capture (that would kill a clocked-in crew member's tracking in
        // a dead-signal area — the bug class we just fixed). ensureArmed() only re-arms if
        // desired-state is already clocked-in, and no-ops when clocked out — so it never leaks
        // tracking on a clocked-out user and never kills a clocked-in one on a guess.
        void traceLifecycle('load_indeterminate', 'ensure_armed');
        void captureController.ensureArmed();
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (state === 'clocked_in' && active) {
      setElapsed(fmtElapsed(active.clock_in));
      timerRef.current = setInterval(() => setElapsed(fmtElapsed(active.clock_in)), 30_000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [state, active]);

  // ★ Capture lifecycle is OWNED by lib/captureController (app-level, clock-driven) — NOT this
  // component. This effect ONLY subscribes to mode changes so the banner stays honest; it has
  // NO cleanup that stops capture. Navigating away from PunchCard no longer tears capture down —
  // that was the B-4 bug. The actual start/stop is driven by setClockState() calls where the
  // clock state resolves (load(), handleClockIn, handleClockOut) and by App.tsx on session end.
  useEffect(() => {
    setCaptureModeState(captureController.getCaptureMode());
    return captureController.subscribe(() => {
      setCaptureModeState(captureController.getCaptureMode());
    });
  }, []);

  async function handleClockIn(asTravel = false) {
    setBusy(true);
    setActionError('');
    try {
      const tz = deviceTimeZone();
      // Travel punch = deliberately project-less (clocked-in ≠ on-a-job). Otherwise
      // attribute to today's scheduled job (or none, when there is no schedule).
      const useProjectId = asTravel ? null : projectId;
      // One-shot GPS at punch (foreground). Included in the punch AND captured as an
      // observation. Taken BEFORE the write so its captured_at is inside the clock window.
      const fix = await getOneShotFix();
      const res = await authedFetch('/time-entries/clock-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Attribute the punch to today's scheduled job (server also derives as a fallback,
        // on the caller's LOCAL day via tz so attribution matches packet visibility).
        body: JSON.stringify({
          ...(useProjectId ? { project_id: useProjectId } : {}),
          ...(tz ? { tz } : {}),
          ...(fix ? { gps_clock_in_lat: fix.lat, gps_clock_in_lng: fix.lng } : {}),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        setActionError(String(body.detail ?? `Clock-in failed (${res.status})`));
        return;
      }
      setActive((await res.json()) as ActiveEntry);
      setState('clocked_in');
      void captureController.setClockState(true, 'clock_in'); // arm capture on a fresh punch
      if (fix) void captureObservation(fix, { event: 'clock_in' });
    } catch (e) {
      setActionError(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : 'Offline — can’t clock in right now.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleClockOut() {
    if (!active) return;
    setBusy(true);
    setActionError('');
    try {
      const fix = await getOneShotFix(); // exit fix, captured while still on-clock
      const res = await authedFetch(`/time-entries/${active.id}/clock-out`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fix ? { gps_clock_out_lat: fix.lat, gps_clock_out_lng: fix.lng } : {}),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        setActionError(String(body.detail ?? `Clock-out failed (${res.status})`));
        return;
      }
      void captureController.setClockState(false, 'clock_out'); // off-clock = capture stops HARD
      if (fix) void captureObservation(fix, { event: 'clock_out' });
      setActive(null);
      setState('clocked_out');
    } catch (e) {
      setActionError(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : 'Offline — can’t clock out right now.',
      );
    } finally {
      setBusy(false);
    }
  }

  const isIn = state === 'clocked_in';

  return (
    <View style={[s.card, isIn && s.cardLive]}>
      {/* ── E-4 / AC-1: tracking state is HONEST — a green banner never covers a fallback path ── */}
      {isIn ? (
        captureMode === 'background' ? (
          <View style={s.trackBanner}>
            <View style={s.trackDot} />
            <Text style={s.trackText}>TRACKING</Text>
            <Text style={s.trackSub} numberOfLines={1}>
              recording location · {active?.project_id ? (jobLabel ?? 'job') : 'travel'}
            </Text>
          </View>
        ) : captureMode === 'foreground-fallback' ? (
          <View style={s.trackBannerLimited}>
            <View style={s.trackRow}>
              <View style={s.trackDotLimited} />
              <Text style={s.trackTextLimited}>TRACKING LIMITED</Text>
            </View>
            <Text style={s.trackSubLimited}>
              Only while this screen is open — locking the phone stops tracking. Hours may be incomplete.
            </Text>
          </View>
        ) : captureMode === 'off' ? (
          <View style={s.trackBannerErr}>
            <Text style={s.trackTextErr}>TRACKING UNAVAILABLE</Text>
            <Text style={s.trackSubErr}>
              Location permission is off — job-site hours can’t be verified.
            </Text>
          </View>
        ) : (
          <View style={s.trackBannerOff}>
            <Text style={s.trackTextOff}>STARTING TRACKING…</Text>
          </View>
        )
      ) : (
        <View style={s.trackBannerOff}>
          <Text style={s.trackTextOff}>LOCATION TRACKING OFF</Text>
        </View>
      )}

      <View style={s.headerRow}>
        <Text style={[s.status, isIn && s.statusLive]}>
          {state === 'clocked_in' ? 'CLOCKED IN'
            : state === 'offline' ? 'CLOCK OFFLINE'
            : state === 'error' ? 'CLOCK ERROR'
            : 'NOT CLOCKED IN'}
        </Text>
        {isIn && active ? <Text style={s.since}>since {fmtTime(active.clock_in)}</Text> : null}
      </View>

      {jobLabel ? <Text style={s.jobLabel} numberOfLines={1}>{jobLabel}</Text> : null}

      {state === 'loading' ? (
        <ActivityIndicator color="#c9a063" style={{ marginVertical: 18 }} />
      ) : state === 'offline' ? (
        <Text style={s.offlineNote}>Reconnect to clock in or out.</Text>
      ) : state === 'error' ? (
        <Text style={s.offlineNote}>Session expired — sign out and back in.</Text>
      ) : isIn && active ? (
        <>
          <Text style={s.elapsed}>{elapsed}</Text>
          <Pressable
            style={[s.btn, s.btnOut, busy && s.btnDisabled]}
            onPress={handleClockOut}
            disabled={busy}
          >
            {busy ? <ActivityIndicator color="#e05555" /> : <Text style={s.btnOutText}>CLOCK OUT</Text>}
          </Pressable>
        </>
      ) : (
        <>
          <Pressable
            style={[s.btn, s.btnIn, busy && s.btnDisabled]}
            onPress={() => handleClockIn(false)}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator color="#0a0a0a" />
            ) : (
              <Text style={s.btnInText}>{projectId ? 'CLOCK IN ON JOB' : 'CLOCK IN'}</Text>
            )}
          </Pressable>
          {/* Travel override — only when a scheduled job WOULD auto-attribute. */}
          {projectId ? (
            <Pressable
              style={[s.travelBtn, busy && s.btnDisabled]}
              onPress={() => handleClockIn(true)}
              disabled={busy}
            >
              <Text style={s.travelBtnText}>CLOCK IN AS TRAVEL — NO JOB</Text>
            </Pressable>
          ) : null}
        </>
      )}

      {actionError ? <Text style={s.actionErr}>{actionError}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: '#0e0e0e',
    borderWidth: 1,
    borderColor: '#1c1c1c',
    borderRadius: 16,
    padding: 20,
  },
  cardLive: { borderColor: '#2a2410', backgroundColor: '#100d06' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  status: {
    fontSize: 11,
    fontWeight: '700',
    color: '#3a3a3a',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  statusLive: { color: '#c9a063' },
  since: { fontSize: 12, color: '#666' },
  jobLabel: { fontSize: 13, color: '#8a8a8a', marginTop: 6 },
  elapsed: {
    fontSize: 46,
    fontWeight: '200',
    color: '#e8e8e8',
    letterSpacing: -1,
    marginTop: 10,
    marginBottom: 4,
  },
  offlineNote: { fontSize: 13, color: '#555', marginTop: 12, marginBottom: 4 },
  btn: {
    height: 60,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  btnIn: { backgroundColor: '#c9a063' },
  btnOut: { backgroundColor: '#140808', borderWidth: 1, borderColor: '#3d1a1a' },
  btnDisabled: { opacity: 0.45 },
  travelBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#2b2b2b',
    backgroundColor: '#0b0b0b',
  },
  travelBtnText: { fontSize: 13, fontWeight: '700', color: '#9a9a9a', letterSpacing: 1 },
  btnInText: { fontSize: 15, fontWeight: '800', color: '#0a0a0a', letterSpacing: 2.5 },
  btnOutText: { fontSize: 15, fontWeight: '800', color: '#e05555', letterSpacing: 2.5 },
  actionErr: { color: '#e05555', fontSize: 12, textAlign: 'center', marginTop: 12 },
  trackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0c1a0c',
    borderWidth: 1,
    borderColor: '#1f3d1f',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
  },
  trackDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#3ddc84' },
  trackText: { fontSize: 12, fontWeight: '800', color: '#3ddc84', letterSpacing: 2 },
  trackSub: { flex: 1, fontSize: 12, color: '#6f8f6f' },
  trackBannerOff: {
    backgroundColor: '#0d0d0d',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
  },
  trackTextOff: { fontSize: 11, fontWeight: '700', color: '#4a4a4a', letterSpacing: 1.5 },
  // foreground-fallback — honest "this is NOT the full thing" (amber warning)
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trackBannerLimited: {
    flexDirection: 'column',
    gap: 5,
    backgroundColor: '#1a1405',
    borderWidth: 1,
    borderColor: '#4a3a12',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
  },
  trackDotLimited: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#d9a441' },
  trackTextLimited: { fontSize: 12, fontWeight: '800', color: '#d9a441', letterSpacing: 2 },
  trackSubLimited: { fontSize: 12, color: '#b08a3e', lineHeight: 16 },
  // permission off — not tracking, and why (red)
  trackBannerErr: {
    flexDirection: 'column',
    gap: 5,
    backgroundColor: '#1a0808',
    borderWidth: 1,
    borderColor: '#3d1a1a',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
  },
  trackTextErr: { fontSize: 12, fontWeight: '800', color: '#e05555', letterSpacing: 2 },
  trackSubErr: { fontSize: 12, color: '#b06a6a', lineHeight: 16 },
});
