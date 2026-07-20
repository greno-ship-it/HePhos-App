// HomeScreen — the PRO surface home (P1.1). Three bands over the cached Work Packet:
//   Band 1  PunchCard        — live clock in/out, scheduled-job aware
//   Band 2  Assignment cards — today or this week (Day/Week toggle), tap → MyJob
//   Band 3  Feed             — empty-state placeholder (P1.4 fills it)
//
// Data comes from loadPacket(fetchPacket, packetStorage): network-first, cache-fallback.
// A cache render shows an offline banner; a lapsed offline grant shows the pause banner.
// Cached data is readable forever — an offline first-run with no cache is the only
// truly empty state.

import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchPacket } from '../lib/api';
import { grantExpired, loadPacket } from '../lib/packet';
import type { JobPacket, PacketSource, ScheduleEntry, WorkPacket } from '../lib/packet';
import { packetStorage } from '../lib/packetCache';
import { fetchFeed } from '../lib/comms';
import { ErrorBoundary, SectionErrorBoundary } from '../components/ErrorBoundary';
import { ConcreteCard } from '../lib/theme/primitives/ConcreteCard';
import { EngravedText } from '../lib/theme/primitives/EngravedText';
import { GunmetalButton } from '../lib/theme/primitives/GunmetalButton';
import { concrete, electric, fontFamily, gold } from '../lib/theme/tokens';
import { CaptureScreen } from './CaptureScreen';
import { FeedScreen } from './FeedScreen';
import { IncidentScreen } from './IncidentScreen';
import { MyJobScreen } from './MyJobScreen';
import { PTOScreen } from './PTOScreen';
import { PunchCard } from './PunchCard';
import { QuickRequestModal } from './QuickRequestModal';
import { TaskTraceScreen } from './TaskTraceScreen';

// Lazy so the design-system preview — and the Skia dependency it pulls in — stays
// OFF the boot path. Login, punch and capture must not carry a Skia dependency; a
// Skia problem can then only affect the preview screen itself.
//
// The earlier suspicion that a rejecting import() was the crash is now ruled out:
// the real cause was react-native-reanimated missing (Skia 2.x requires it at
// runtime despite declaring it optional). So the lazy boundary is safe to restore,
// and it is paired with an ErrorBoundary below — Suspense catches a PENDING chunk,
// never a REJECTED one.
const DesignSystemPreview = lazy(() =>
  import('./DesignSystemPreview').then((m) => ({ default: m.DesignSystemPreview })),
);

type LoadState = 'loading' | 'ready' | 'empty' | 'error';
type Range = 'day' | 'week';

function fmtEntryTime(entry: ScheduleEntry): string {
  if (!entry.start_datetime) return '';
  return new Date(entry.start_datetime).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function fmtEntryDay(entry: ScheduleEntry): string {
  if (!entry.start_datetime) return '';
  return new Date(entry.start_datetime).toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function HomeScreen() {
  const [state, setState] = useState<LoadState>('loading');
  const [packet, setPacket] = useState<WorkPacket | null>(null);
  const [source, setSource] = useState<PacketSource>('none');
  const [errorMsg, setErrorMsg] = useState('');
  const [range, setRange] = useState<Range>('day');
  const [openJob, setOpenJob] = useState<{ job: JobPacket; entry: ScheduleEntry | null } | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const [quickReqOpen, setQuickReqOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [feedOpen, setFeedOpen] = useState(false);
  const [feedUnacked, setFeedUnacked] = useState<number | null>(null);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [ptoOpen, setPtoOpen] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false); // INSTRUMENT-001 debug view
  const [designOpen, setDesignOpen] = useState(false); // Slice 1 design-system preview

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const result = await loadPacket(fetchPacket, packetStorage);
      if (cancelled) return;
      setSource(result.source);
      if (result.packet) {
        setPacket(result.packet);
        setState('ready');
      } else {
        // No network AND nothing cached — the only genuinely empty state.
        setErrorMsg(result.error ?? 'Could not load your work packet.');
        setState('empty');
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Lightweight feed pulse for the Band-3 unacked badge (best-effort; offline → null).
  const refreshFeedBadge = useCallback(async () => {
    try {
      const feed = await fetchFeed('company');
      setFeedUnacked(feed.unacked);
    } catch {
      setFeedUnacked(null);
    }
  }, []);

  useEffect(() => {
    refreshFeedBadge();
  }, [refreshFeedBadge]);

  // ── Job routing ──────────────────────────────────────────────────────────────
  if (openJob) {
    return <MyJobScreen job={openJob.job} entry={openJob.entry} onBack={() => setOpenJob(null)} />;
  }

  if (state === 'loading') {
    return (
      <View style={s.centered}>
        <ActivityIndicator color="#c9a063" size="large" />
        <Text style={s.loadingLabel}>Loading your day…</Text>
      </View>
    );
  }

  if (state === 'empty') {
    return (
      <View style={s.centered}>
        <Text style={s.proLabel}>PRO</Text>
        <Text style={s.emptyTitle}>No work packet yet</Text>
        <Text style={s.emptyBody}>
          You’re offline and nothing is cached yet.{'\n'}
          Reconnect once to download your schedule — after that it’s readable offline.
        </Text>
      </View>
    );
  }

  const p = packet!;
  const entries = range === 'day' ? p.schedule.today : p.schedule.week;
  const jobsByProject = new Map<string, JobPacket>();
  for (const j of p.jobs) jobsByProject.set(j.project_id, j);
  const todaysFirstJob =
    p.schedule.today.length > 0 && p.schedule.today[0].project_id
      ? jobsByProject.get(p.schedule.today[0].project_id ?? '')
      : undefined;

  const offline = source === 'cache';
  const grantDead = grantExpired(p.offline_grant);

  function openEntry(entry: ScheduleEntry) {
    if (!entry.project_id) return;
    const job = jobsByProject.get(entry.project_id);
    if (job) setOpenJob({ job, entry });
  }

  if (captureOpen) {
    return (
      <CaptureScreen
        projectId={todaysFirstJob?.project_id ?? null}
        projectName={todaysFirstJob?.name ?? null}
        onBack={() => setCaptureOpen(false)}
      />
    );
  }

  if (feedOpen) {
    return <FeedScreen onBack={() => { setFeedOpen(false); refreshFeedBadge(); }} />;
  }

  if (incidentOpen) {
    return (
      <IncidentScreen
        projectId={todaysFirstJob?.project_id ?? null}
        onBack={() => setIncidentOpen(false)}
      />
    );
  }

  if (ptoOpen) {
    return <PTOScreen employeeId={p.employee_id} onBack={() => setPtoOpen(false)} />;
  }

  if (traceOpen) {
    return <TaskTraceScreen onBack={() => setTraceOpen(false)} />;
  }

  if (designOpen) {
    return (
      <ErrorBoundary onBack={() => setDesignOpen(false)}>
        <Suspense
          fallback={
            <View style={s.centered}>
              <ActivityIndicator color="#c9a063" />
            </View>
          }
        >
          <DesignSystemPreview onBack={() => setDesignOpen(false)} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <View style={s.rootWrap}>
    <ScrollView style={s.root} contentContainerStyle={s.content}>
      {/* Banners */}
      {offline ? (
        <View style={[s.banner, s.bannerOffline]}>
          <Text style={s.bannerText}>Offline — showing your last synced day.</Text>
        </View>
      ) : null}
      {grantDead ? (
        <View style={[s.banner, s.bannerGrant]}>
          <Text style={s.bannerTextWarn}>
            Offline access expired — reconnect to keep capturing.
          </Text>
        </View>
      ) : null}

      {/* Band 1 — Punch */}
      <PunchCard
        employeeId={p.employee_id}
        jobLabel={todaysFirstJob?.name ?? p.schedule.today[0]?.title ?? null}
        projectId={todaysFirstJob?.project_id ?? p.schedule.today[0]?.project_id ?? null}
      />

      {/* Band 2 — Assignments */}
      <View style={s.bandHeader}>
        <SectionErrorBoundary label="Band title">
          <EngravedText size={12}>Assignments</EngravedText>
        </SectionErrorBoundary>
        <View style={s.toggle}>
          {(['day', 'week'] as Range[]).map((r) => (
            <GunmetalButton
              key={r}
              label={r === 'day' ? 'Today' : 'Week'}
              active={range === r}
              onPress={() => setRange(r)}
              style={s.toggleBtn}
            />
          ))}
        </View>
      </View>

      {entries.length === 0 ? (
        <ConcreteCard>
          <Text style={s.emptyCardText}>
            {range === 'day' ? 'Nothing scheduled today.' : 'Nothing scheduled this week.'}
          </Text>
        </ConcreteCard>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.cardRow}
        >
          {entries.map((entry) => {
            const job = entry.project_id ? jobsByProject.get(entry.project_id) : undefined;
            const tappable = !!job;
            return (
              <Pressable
                key={entry.id}
                onPress={() => openEntry(entry)}
                disabled={!tappable}
                style={({ pressed }) => [s.assignPress, pressed && tappable && s.assignPressed]}
              >
                {/* Working container — cast concrete, gold rim. Text flips to the
                    dark concrete.text token against the light material. */}
                <ConcreteCard style={s.assignCard}>
                  <Text style={s.assignTime}>
                    {range === 'week' ? fmtEntryDay(entry) : fmtEntryTime(entry)}
                  </Text>
                  <Text style={s.assignName} numberOfLines={2}>
                    {job?.name ?? entry.title ?? 'Assignment'}
                  </Text>
                  {entry.team_label ? (
                    <Text style={s.assignTeam} numberOfLines={1}>{entry.team_label}</Text>
                  ) : null}
                  {tappable ? <Text style={s.assignChevron}>Open ›</Text> : null}
                </ConcreteCard>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Band 3 — Feed */}
      <View style={s.bandHeader}>
        <SectionErrorBoundary label="Band title">
          <EngravedText size={12}>Feed</EngravedText>
        </SectionErrorBoundary>
        {feedUnacked && feedUnacked > 0 ? (
          <View style={s.feedBadge}>
            <Text style={s.feedBadgeText}>{feedUnacked} to acknowledge</Text>
          </View>
        ) : null}
      </View>
      <Pressable
        onPress={() => setFeedOpen(true)}
        style={({ pressed }) => [pressed && s.assignPressed]}
      >
        <ConcreteCard>
          <View style={s.feedRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.feedCardText}>Company feed</Text>
              <Text style={s.feedCardHint}>
                {feedUnacked && feedUnacked > 0
                  ? `${feedUnacked} safety item${feedUnacked === 1 ? '' : 's'} need your acknowledgement`
                  : 'Announcements, safety alerts, crew rooms'}
              </Text>
            </View>
            <Text style={s.feedChevron}>›</Text>
          </View>
        </ConcreteCard>
      </Pressable>

      <Text style={s.syncNote}>
        {offline ? 'Last synced ' : 'Synced '}
        {new Date(p.generated_at).toLocaleString([], {
          month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
        })}
      </Text>
    </ScrollView>

      {/* Global "+" */}
      <Pressable style={s.fab} onPress={() => setPlusOpen(true)}>
        <Text style={s.fabText}>+</Text>
      </Pressable>

      {/* Action chooser */}
      <Modal visible={plusOpen} transparent animationType="fade" onRequestClose={() => setPlusOpen(false)}>
        <Pressable style={s.chooserOverlay} onPress={() => setPlusOpen(false)}>
          <Pressable style={s.chooser} onPress={() => {}}>
            <Pressable
              style={s.chooserItem}
              onPress={() => { setPlusOpen(false); setCaptureOpen(true); }}
            >
              <Text style={s.chooserItemText}>Capture photo</Text>
              <Text style={s.chooserItemSub}>
                {todaysFirstJob?.name ?? 'Unfiled'}
              </Text>
            </Pressable>
            <Pressable
              style={s.chooserItem}
              onPress={() => { setPlusOpen(false); setQuickReqOpen(true); }}
            >
              <Text style={s.chooserItemText}>Quick work request</Text>
              <Text style={s.chooserItemSub}>Flag something for the office</Text>
            </Pressable>
            <Pressable
              style={s.chooserItem}
              onPress={() => { setPlusOpen(false); setIncidentOpen(true); }}
            >
              <Text style={[s.chooserItemText, { color: '#e05555' }]}>Report incident / near-miss</Text>
              <Text style={s.chooserItemSub}>Escalates to the owner immediately</Text>
            </Pressable>
            <Pressable
              style={s.chooserItem}
              onPress={() => { setPlusOpen(false); setPtoOpen(true); }}
            >
              <Text style={s.chooserItemText}>Request time off</Text>
              <Text style={s.chooserItemSub}>PTO / leave</Text>
            </Pressable>
            <Pressable
              style={s.chooserItem}
              onPress={() => { setPlusOpen(false); setTraceOpen(true); }}
            >
              <Text style={s.chooserItemText}>Diagnostics — task trace</Text>
              <Text style={s.chooserItemSub}>Background-capture breadcrumb (INSTRUMENT-001)</Text>
            </Pressable>
            <Pressable
              style={s.chooserItem}
              onPress={() => { setPlusOpen(false); setDesignOpen(true); }}
            >
              <Text style={s.chooserItemText}>Design System</Text>
              <Text style={s.chooserItemSub}>Material primitives + token swatches</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <QuickRequestModal visible={quickReqOpen} onClose={() => setQuickReqOpen(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  rootWrap: { flex: 1, backgroundColor: '#0a0a0a' },
  root: { flex: 1, backgroundColor: '#0a0a0a' },
  content: { padding: 18, paddingBottom: 96 },

  // Global "+"
  fab: {
    position: 'absolute', right: 20, bottom: 28,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#c9a063', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  fabText: { color: '#0a0a0a', fontSize: 30, fontWeight: '300', marginTop: -2 },
  chooserOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  chooser: {
    backgroundColor: '#111',
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    borderTopWidth: 1, borderColor: '#222', padding: 12, paddingBottom: 34,
  },
  chooserItem: {
    paddingVertical: 15, paddingHorizontal: 16,
    borderRadius: 12, marginBottom: 4,
  },
  chooserItemText: { color: '#e8e8e8', fontSize: 16, fontWeight: '600' },
  chooserItemSub: { color: '#555', fontSize: 12, marginTop: 3 },

  centered: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  loadingLabel: { color: '#555', fontSize: 13, marginTop: 14, letterSpacing: 0.5 },
  proLabel: {
    fontSize: 10, fontWeight: '700', color: '#c9a063',
    letterSpacing: 3, textTransform: 'uppercase', marginBottom: 12,
  },
  emptyTitle: { fontSize: 18, fontWeight: '600', color: '#888', marginBottom: 10 },
  emptyBody: { fontSize: 14, color: '#444', textAlign: 'center', lineHeight: 22 },

  // Banners
  banner: {
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 14,
    marginBottom: 14,
    borderWidth: 1,
  },
  bannerOffline: { backgroundColor: '#0a1420', borderColor: '#1d3a5c' },
  bannerGrant: { backgroundColor: '#1a1206', borderColor: '#4a3410' },
  bannerText: { fontSize: 12, color: '#7db3e8', letterSpacing: 0.3 },
  bannerTextWarn: { fontSize: 12, color: '#d6a94e', letterSpacing: 0.3 },

  // Band headers
  bandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 26,
    marginBottom: 12,
  },
  bandTitle: {
    fontSize: 12, fontWeight: '700', color: '#777',
    letterSpacing: 1.5, textTransform: 'uppercase',
  },

  // Day/Week toggle — gunmetal, "things you touch"
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toggleBtn: { paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'center' },

  // Assignment cards — concrete working containers
  cardRow: { gap: 12, paddingRight: 6, paddingVertical: 2 },
  assignPress: { width: 190 },
  assignPressed: { opacity: 0.88 },
  assignCard: { width: 190, minHeight: 140 },
  assignTime: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 12,
    color: electric.core,
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  assignName: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 16,
    color: concrete.text,
    lineHeight: 21,
  },
  assignTeam: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    color: concrete.text,
    opacity: 0.6,
    marginTop: 8,
  },
  assignChevron: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 12,
    color: gold.deep,
    marginTop: 'auto',
    paddingTop: 12,
  },

  // Feed band-3 card
  feedBadge: {
    backgroundColor: '#3a1414', borderWidth: 1, borderColor: '#5c1d1d',
    borderRadius: 10, paddingVertical: 3, paddingHorizontal: 9,
  },
  feedBadgeText: { color: '#e0803a', fontSize: 11, fontWeight: '700' },
  feedRow: { flexDirection: 'row', alignItems: 'center' },
  feedCardText: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 15,
    color: concrete.text,
  },
  feedCardHint: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    color: concrete.text,
    opacity: 0.65,
    marginTop: 4,
    lineHeight: 17,
  },
  feedChevron: { color: gold.deep, fontSize: 22, marginLeft: 12 },

  // Empty state inside a concrete card
  emptyCardText: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    color: concrete.text,
    opacity: 0.7,
  },

  syncNote: {
    fontSize: 11, color: '#333', textAlign: 'center',
    marginTop: 28, letterSpacing: 0.3,
  },
});
