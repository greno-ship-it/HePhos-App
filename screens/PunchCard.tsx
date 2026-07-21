// PunchCard — Band 1 of the PRO home. Self-contained clock in/out that reuses
// /time-entries/active + clock-in/out, surfacing the scheduled job for context.
//
// Network-dependent by design: the punch is a live write, so when offline it shows
// an honest "unavailable" state rather than a stale button (offline doctrine —
// capture/writes pause honestly). Clock-in/out derive the employee from the Arbor
// token server-side; the active lookup needs the employee id from the packet.

// ── PRESENTATION NOTE (Slice 2) ──────────────────────────────────────────────
// This file's STYLES were updated to the material language; no logic, lifecycle
// or capture behaviour was touched. The card is now a concrete working container
// with a gold rim, matching the assignment and feed bands around it.
//
// The tracking banners are DELIBERATELY unchanged — they keep their dark blocks
// and saturated green/amber/red. Those states (TRACKING / TRACKING LIMITED /
// TRACKING UNAVAILABLE) are safety-critical and were designed to be unmistakable;
// re-toning them for a light background risks making "limited" read as "fine".
// Dark blocks on light concrete read as an inset instrument strip, which is both
// legible and on-language.
// ─────────────────────────────────────────────────────────────────────────────

import * as Crypto from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AuthError, authedFetch } from '../lib/api';
import { ConcreteCard } from '../lib/theme/primitives/ConcreteCard';
import { GunmetalButton } from '../lib/theme/primitives/GunmetalButton';
import { concrete, fontFamily, gold } from '../lib/theme/tokens';
import { deviceTimeZone } from '../lib/deviceTz';
import { stopClockGatedCapture, type StartMode } from '../lib/backgroundLocation';
import * as captureController from '../lib/captureController';
import { captureObservation, getOneShotFix, type Fix } from '../lib/locationTracking';
import { drainPunches } from '../lib/punchDrain';
import { enqueuePunch, LOCAL_ID_PREFIX } from '../lib/punchQueue';
import {
  clearLocalShift,
  getLocalShift,
  punchStore,
  setLocalShift,
} from '../lib/punchStore';
import { kindForStatus } from '../lib/syncQueue';
import { traceLifecycle } from '../lib/taskTrace';

interface ActiveEntry {
  id: string;                 // server entry id, OR a `local:` id for a shift opened offline
  clock_in: string;           // ISO 8601
  project_id?: string | null; // null = clocked in as travel (no job)
}

// ★ The exit/entry GPS fix must never be able to BLOCK the punch. getCurrentPositionAsync can
// hang indefinitely with no signal, and clock-out must stop tracking promptly no matter what.
// Bounded so a dead GPS costs us the fix, never the punch.
async function boundedFix(ms = 4000): Promise<Fix | null> {
  return Promise.race([
    getOneShotFix().catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

/**
 * ★★ HARD STOP — the single most important function in this file.
 * Ends tracking locally and unconditionally. Belt AND suspenders: setClockState(false) is the
 * controller path (it also sets desiredClockedIn=false so ensureArmed() can never re-arm), and
 * stopClockGatedCapture() is a direct second call in case the controller path throws.
 * Nothing here touches the network. Nothing here can be skipped by a failed request.
 */
async function hardStopTracking(): Promise<void> {
  try {
    await captureController.setClockState(false, 'clock_out');
  } catch {
    /* fall through to the direct stop below */
  }
  try {
    await stopClockGatedCapture();
  } catch {
    /* the persisted flag is cleared first inside stopBackgroundTracking, so the task is
       already inert even if stopLocationUpdatesAsync itself failed */
  }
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
  // ★ Punch recorded locally but not yet accepted by the server. Tracking is already correct;
  // this is purely an honesty indicator about the PAY record.
  const [syncPending, setSyncPending] = useState(false);
  const [offline, setOffline] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      // ★ STEP 1 — LOCAL FIRST. The local shift record is the authoritative answer to "am I on
      // the clock", and it is available with no network. This is what makes the switch operable
      // offline; previously this question could only be answered by the server, so a dead zone
      // left the worker with no buttons at all.
      const local = await getLocalShift();
      if (cancelled) return;
      if (local) {
        setActive({ id: local.local_entry_id, clock_in: local.clock_in, project_id: local.project_id });
        setState('clocked_in');
        setSyncPending(local.pending);
      } else {
        setState('clocked_out');
      }

      // ★ STEP 2 — reconcile against the server, which is authoritative for TIME/PAY only.
      try {
        const res = await authedFetch(`/time-entries/active?employee_id=${employeeId}`);
        if (cancelled) return;
        if (!res.ok) return; // keep local truth; a bad response is not a clock decision

        const { active_entry } = (await res.json()) as { active_entry: ActiveEntry | null };
        if (cancelled) return;
        setOffline(false);

        if (active_entry) {
          // Server thinks a shift is open. Adopt it ONLY if we have not locally ended it —
          // a queued clock-out means the user already pressed the switch and the server just
          // has not heard yet. Re-adopting would resurrect a shift the worker ended.
          const queued = await punchStore.all();
          const closing = queued.some(
            (p) =>
              p.kind === 'clock_out' &&
              p.status !== 'done' &&
              (p.local_entry_id === active_entry.id || p.server_entry_id === active_entry.id),
          );
          if (cancelled) return;
          if (closing) {
            void traceLifecycle('load_reconcile', 'server_active_but_clockout_queued');
            return; // stay clocked out locally; the queued punch will close it
          }
          if (!local) {
            // Genuinely clocked in (e.g. punched on another device / fresh install). Adopt.
            await setLocalShift({
              local_entry_id: active_entry.id,
              server_entry_id: active_entry.id,
              clock_in: active_entry.clock_in,
              project_id: active_entry.project_id ?? null,
              pending: false,
            });
            setActive(active_entry);
            setState('clocked_in');
            setSyncPending(false);
          }
          void captureController.setClockState(true, 'punch_load');
        } else {
          // Server says no open shift.
          if (local?.pending) {
            // Our opening clock-in simply has not synced yet — NOT a clock-out. Keep tracking.
            void traceLifecycle('load_reconcile', 'local_pending_clockin_unsynced');
            void captureController.ensureArmed();
            return;
          }
          // Local agrees, or the shift was closed elsewhere → reconcile to clocked out.
          await clearLocalShift();
          setActive(null);
          setState('clocked_out');
          setSyncPending(false);
          void captureController.setClockState(false, 'punch_load');
        }
      } catch (e) {
        if (cancelled) return;
        if (e instanceof AuthError) {
          setState('error');
          return;
        }
        // ★ Offline. NOT a clock decision — we keep whatever the local record said above.
        // ensureArmed() only re-arms when desired-state is already clocked-in, so it never
        // leaks tracking for a clocked-out user and never kills a clocked-in one on a guess.
        setOffline(true);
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

  // ══ CHANGE B — clock-IN: server first, local start + queue on a DELIVERY failure ══
  //
  // ★ THE ASYMMETRY IS DELIBERATE. Clock-in stays FAIL-CLOSED against a server REFUSAL (a 4xx
  // means a business rule said no — e.g. already clocked in — and starting tracking anyway
  // would be capturing without authority). But a DELIVERY failure (offline, 5xx, lapsed
  // session) is not a refusal, and must not stop a worker starting their shift. In that case
  // we start locally and queue the punch.
  //
  // Failing clock-in lands on the safe side (no tracking); failing clock-OUT lands on the
  // unsafe side (tracking continues) — which is exactly why the two are handled differently.
  async function handleClockIn(asTravel = false) {
    setBusy(true);
    setActionError('');
    const tz = deviceTimeZone();
    // Travel punch = deliberately project-less (clocked-in ≠ on-a-job). Otherwise
    // attribute to today's scheduled job (or none, when there is no schedule).
    const useProjectId = asTravel ? null : projectId;
    // One-shot GPS at punch (foreground). Bounded so no-signal GPS can't wedge the punch.
    const fix = await boundedFix();
    const occurredAt = new Date().toISOString();

    try {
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

      if (res.ok) {
        // ── ONLINE HAPPY PATH — byte-for-byte the same outcome as before this change ──
        const entry = (await res.json()) as ActiveEntry;
        setActive(entry);
        setState('clocked_in');
        setSyncPending(false);
        await setLocalShift({
          local_entry_id: entry.id,
          server_entry_id: entry.id,
          clock_in: entry.clock_in,
          project_id: entry.project_id ?? null,
          pending: false,
        });
        void captureController.setClockState(true, 'clock_in'); // arm capture on a fresh punch
        if (fix) void captureObservation(fix, { event: 'clock_in' });
        return;
      }

      if (kindForStatus(res.status) === 'terminal') {
        // The server REFUSED (4xx). Honour it — do not start tracking.
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        setActionError(String(body.detail ?? `Clock-in failed (${res.status})`));
        return;
      }
      // 5xx / 401 / 408 / 429 — a delivery problem. Fall through to the local path.
    } catch (e) {
      if (e instanceof AuthError) {
        setActionError('Session expired — sign out and back in.');
        setBusy(false);
        return;
      }
      // Offline — fall through to the local path.
    }

    // ── LOCAL CLOCK-IN: the press is authoritative, the record syncs later ──
    try {
      const localId = LOCAL_ID_PREFIX + Crypto.randomUUID();
      await setLocalShift({
        local_entry_id: localId,
        server_entry_id: null,
        clock_in: occurredAt,
        project_id: useProjectId ?? null,
        pending: true,
      });
      await enqueuePunch(punchStore, {
        client_key: Crypto.randomUUID(),
        kind: 'clock_in',
        occurred_at: occurredAt,
        local_entry_id: localId,
        project_id: useProjectId ?? null,
        tz,
        lat: fix?.lat ?? null,
        lng: fix?.lng ?? null,
      });
      setActive({ id: localId, clock_in: occurredAt, project_id: useProjectId ?? null });
      setState('clocked_in');
      setSyncPending(true);
      void captureController.setClockState(true, 'clock_in'); // tracking starts NOW
      if (fix) void captureObservation(fix, { event: 'clock_in' });
      setActionError('Clocked in — will sync when back online.');
      void drainPunches();
    } catch {
      setActionError('Could not start the shift. Try again.');
    } finally {
      setBusy(false);
    }
  }

  // ══ CHANGE A — clock-OUT: LOCAL STOP FIRST, unconditionally, before any network ══
  async function handleClockOut() {
    const entry = active;
    if (!entry) return;
    setBusy(true);
    setActionError('');

    // Exit fix taken while STILL on-clock, so the observation is inside the clock window
    // exactly as before. Bounded — a hanging GPS can never delay the stop below.
    const fix = await boundedFix();
    if (fix) void captureObservation(fix, { event: 'clock_out' });

    // ════════════════════════════════════════════════════════════════════════════════
    // ★★ THE STOP. Unconditional, before any network call, outside the try/catch of the
    // request. Tracking ends the instant the button is pressed. Nothing below this line
    // can leave tracking running — a failed, refused, or offline punch cannot skip it.
    // ════════════════════════════════════════════════════════════════════════════════
    await hardStopTracking();
    await clearLocalShift();
    setActive(null);
    setState('clocked_out');
    void traceLifecycle('clock_out_local_stop', entry.id);

    // ── Now record the punch. Delivery failure changes the PAY record's timing, never
    //    the tracking state, which is already off. ──
    const occurredAt = new Date().toISOString();
    try {
      const res = await authedFetch(`/time-entries/${entry.id}/clock-out`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fix ? { gps_clock_out_lat: fix.lat, gps_clock_out_lng: fix.lng } : {}),
      });
      if (res.ok) {
        setSyncPending(false);
        setBusy(false);
        return; // ── ONLINE HAPPY PATH — same outcome as before ──
      }
      if (kindForStatus(res.status) === 'terminal') {
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        // Tracking is ALREADY off; this only reports that the pay record was rejected.
        setActionError(String(body.detail ?? `Clock-out rejected (${res.status}) — tracking stopped.`));
        setBusy(false);
        return;
      }
    } catch {
      /* offline / lapsed session — queue below */
    }

    // ── Queue the punch. `entry.id` is either a real server id (clocked in online) or a
    //    `local:` id (clocked in offline); resolveTargetEntryId() handles both, so a shift
    //    opened AND closed offline syncs as ONE entry, not two orphans. ──
    try {
      await enqueuePunch(punchStore, {
        client_key: Crypto.randomUUID(),
        kind: 'clock_out',
        occurred_at: occurredAt,
        local_entry_id: entry.id,
        lat: fix?.lat ?? null,
        lng: fix?.lng ?? null,
      });
      setSyncPending(true);
      setActionError('Clocked out — will sync when back online.');
      void drainPunches();
    } catch {
      setActionError('Clocked out. The time record could not be saved — tell your supervisor.');
    } finally {
      setBusy(false);
    }
  }

  const isIn = state === 'clocked_in';

  return (
    <ConcreteCard style={s.card} rimCurrent={isIn}>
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

      {/* ★ CHANGE D — the switch is ALWAYS operable. There is no longer an offline branch
          that renders zero buttons: the worker's ability to start or end a shift must not
          depend on signal. Offline is surfaced as a note ABOVE the buttons, not instead of
          them. Only a genuine auth failure (we cannot identify the worker at all) blocks. */}
      {offline || syncPending ? (
        <Text style={s.offlineNote}>
          {syncPending
            ? 'Saved on this phone — will sync when back online.'
            : 'Offline — punches are saved here and sync later.'}
        </Text>
      ) : null}

      {state === 'loading' ? (
        <ActivityIndicator color={gold.deep} style={{ marginVertical: 18 }} />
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
          <GunmetalButton
            label={
              busy ? 'CLOCKING IN…'
              : projectId ? 'CLOCK IN ON JOB'
              : 'CLOCK IN'
            }
            onPress={() => handleClockIn(false)}
            disabled={busy}
            style={s.btnIn}
          />
          {/* Travel override — only when a scheduled job WOULD auto-attribute. */}
          {projectId ? (
            <GunmetalButton
              label="CLOCK IN AS TRAVEL — NO JOB"
              onPress={() => handleClockIn(true)}
              disabled={busy}
              style={s.travelBtn}
            />
          ) : null}
        </>
      )}

      {actionError ? <Text style={s.actionErr}>{actionError}</Text> : null}
    </ConcreteCard>
  );
}

const s = StyleSheet.create({
  // Concrete working container. Radius/padding come from ConcreteCard's tokens.
  card: { marginBottom: 4 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  status: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 11,
    color: concrete.text,
    opacity: 0.45,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  // Live state uses the deep gold — the bright golds wash out on light concrete.
  statusLive: { color: gold.deep, opacity: 1 },
  since: { fontFamily: fontFamily.body, fontSize: 12, color: concrete.text, opacity: 0.55 },
  jobLabel: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    color: concrete.text,
    opacity: 0.7,
    marginTop: 6,
  },
  elapsed: {
    fontFamily: fontFamily.body,
    fontSize: 46,
    fontWeight: '200',
    color: concrete.text,
    letterSpacing: -1,
    marginTop: 10,
    marginBottom: 4,
  },
  offlineNote: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    color: concrete.text,
    opacity: 0.6,
    marginTop: 12,
    marginBottom: 4,
  },
  btn: {
    height: 60,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  // Primary punch — gunmetal, full width, CTA height.
  btnIn: { height: 60, marginTop: 14, alignSelf: 'stretch' },
  // Clock-out keeps its danger affordance rather than becoming another gunmetal
  // button: stopping the clock must never be a same-looking tap as starting it.
  btnOut: { backgroundColor: '#140808', borderWidth: 1, borderColor: '#3d1a1a' },
  btnDisabled: { opacity: 0.45 },
  travelBtn: { height: 46, marginTop: 10, alignSelf: 'stretch' },
  btnOutText: { fontSize: 15, fontWeight: '800', color: '#e05555', letterSpacing: 2.5 },
  actionErr: {
    fontFamily: fontFamily.bodyMedium,
    color: '#a11b1b',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
  },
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
