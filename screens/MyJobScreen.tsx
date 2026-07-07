// MyJob (P1.2) — the field-context panel host. Renders the cached job packet
// instantly (offline-first), then fetches the live /projects/{id}/field-context and
// enriches with tasks / blockers / questions + fresher scope/client/team/protocol.
//
// Doctrine: the cached job is readable offline forever; the live context only adds
// when online. Writes (task status, raise blocker, ask question) require connectivity
// and fail honestly. Depth shaping is done server-side — this screen only displays
// what it's given, so it can't leak price/contact bytes the caller isn't entitled to.

import { useCallback, useEffect, useState } from 'react';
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
import type { JobPacket, ScheduleEntry } from '../lib/packet';
import { AlbumScreen } from './AlbumScreen';
import { CaptureScreen } from './CaptureScreen';
import {
  createBlocker,
  createQuestion,
  fetchFieldContext,
  patchTaskStatus,
} from '../lib/fieldContext';
import type { FCBlocker, FCQuestion, FCTask, FieldContext } from '../lib/fieldContext';

interface Props {
  job: JobPacket;
  entry?: ScheduleEntry | null;
  onBack: () => void;
}

type FCState = 'loading' | 'live' | 'offline';

const NEXT_STATUS: Record<string, string> = {
  open: 'in_progress',
  in_progress: 'blocked',
  blocked: 'done',
  done: 'open',
};

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  in_progress: 'In progress',
  blocked: 'Blocked',
  done: 'Done',
};

const STATUS_COLOR: Record<string, string> = {
  open: '#8a8a8a',
  in_progress: '#4ea1ff',
  blocked: '#e0803a',
  done: '#5db55d',
};

function money(v: number | null | undefined): string {
  if (v == null) return '—';
  return `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function MyJobScreen({ job, entry, onBack }: Props) {
  const [fcState, setFcState] = useState<FCState>('loading');
  const [fc, setFc] = useState<FieldContext | null>(null);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [rowError, setRowError] = useState('');

  const [blockerText, setBlockerText] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [submitting, setSubmitting] = useState<'blocker' | 'question' | null>(null);
  const [overlay, setOverlay] = useState<'none' | 'capture' | 'album'>('none');
  // Task-scoped capture: when set, the capture overlay links media to this task.
  const [captureSubject, setCaptureSubject] = useState<{ type: string; id: string } | null>(null);
  const [expandedTask, setExpandedTask] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const data = await fetchFieldContext(job.project_id);
      setFc(data);
      setFcState('live');
    } catch {
      // Offline (or auth) — fall back to the cached job packet.
      setFcState('offline');
    }
  }, [job.project_id]);

  useEffect(() => {
    reload();
  }, [reload]);

  function openTaskCapture(taskId: string) {
    setCaptureSubject({ type: 'task', id: taskId });
    setOverlay('capture');
  }

  // Prefer live context, fall back to the cached job packet for the static panels.
  const scope = fc?.scope ?? job.scope;
  const card = fc?.client_card ?? job.client_card;
  const team = fc?.team ?? job.team;
  const protocol = fc?.site_protocol ?? (job.site_protocol as FieldContext['site_protocol']);
  const hasPrice = scope.contract_value != null || scope.contract_type != null;
  const canChange = fc?.can_change_task_status ?? false;

  async function cycleTask(task: FCTask) {
    if (!canChange || busyTask) return;
    const next = NEXT_STATUS[task.status] ?? 'open';
    setBusyTask(task.id);
    setRowError('');
    try {
      const updated = await patchTaskStatus(task.id, next);
      setFc((prev) =>
        prev ? { ...prev, tasks: prev.tasks.map((t) => (t.id === task.id ? updated : t)) } : prev,
      );
    } catch (e) {
      setRowError(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : e instanceof Error ? e.message : 'Could not update status.',
      );
    } finally {
      setBusyTask(null);
    }
  }

  async function submitBlocker() {
    const text = blockerText.trim();
    if (!text || submitting) return;
    setSubmitting('blocker');
    setRowError('');
    try {
      const created = await createBlocker(job.project_id, text);
      setFc((prev) => (prev ? { ...prev, blockers: [created, ...prev.blockers] } : prev));
      setBlockerText('');
    } catch (e) {
      setRowError(e instanceof Error ? e.message : 'Could not raise blocker.');
    } finally {
      setSubmitting(null);
    }
  }

  async function submitQuestion() {
    const text = questionText.trim();
    if (!text || submitting) return;
    setSubmitting('question');
    setRowError('');
    try {
      const created = await createQuestion(job.project_id, text);
      setFc((prev) => (prev ? { ...prev, questions: [created, ...prev.questions] } : prev));
      setQuestionText('');
    } catch (e) {
      setRowError(e instanceof Error ? e.message : 'Could not send question.');
    } finally {
      setSubmitting(null);
    }
  }

  const jobName = fc?.name ?? job.name;

  if (overlay === 'capture') {
    return (
      <CaptureScreen
        projectId={job.project_id}
        projectName={jobName}
        subjectType={captureSubject?.type}
        subjectId={captureSubject?.id}
        onBack={() => { setOverlay('none'); setCaptureSubject(null); reload(); }}
      />
    );
  }
  if (overlay === 'album') {
    return (
      <AlbumScreen
        projectId={job.project_id}
        projectName={jobName}
        onBack={() => setOverlay('none')}
      />
    );
  }

  return (
    <View style={s.root}>
      <View style={s.topBar}>
        <Pressable style={s.backBtn} onPress={onBack} hitSlop={12}>
          <Text style={s.backText}>‹ Home</Text>
        </Pressable>
        <View style={s.topActions}>
          <Pressable style={s.topAction} onPress={() => setOverlay('capture')} hitSlop={8}>
            <Text style={s.topActionText}>Capture</Text>
          </Pressable>
          <Pressable style={s.topAction} onPress={() => setOverlay('album')} hitSlop={8}>
            <Text style={s.topActionText}>Album</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {/* Identity */}
        <Text style={s.jobName}>{fc?.name ?? job.name ?? 'Untitled project'}</Text>
        {(fc?.project_number ?? job.project_number) ? (
          <Text style={s.projNo}>#{fc?.project_number ?? job.project_number}</Text>
        ) : null}
        {entry?.start_datetime ? (
          <Text style={s.when}>
            {new Date(entry.start_datetime).toLocaleString([], {
              weekday: 'short', month: 'short', day: 'numeric',
              hour: 'numeric', minute: '2-digit',
            })}
          </Text>
        ) : null}

        {fcState === 'offline' ? (
          <View style={s.offlineChip}>
            <Text style={s.offlineChipText}>Offline — showing your last synced job.</Text>
          </View>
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

        {/* Client */}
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

        {/* Tasks */}
        <View style={s.panel}>
          <Text style={s.panelLabel}>Tasks</Text>
          {fcState === 'loading' ? (
            <ActivityIndicator color="#c9a063" style={{ marginVertical: 10 }} />
          ) : !fc ? (
            <Text style={s.needConn}>Reconnect to see tasks.</Text>
          ) : fc.tasks.length === 0 ? (
            <Text style={s.emptyLine}>No tasks yet.</Text>
          ) : (
            fc.tasks.map((t: FCTask) => {
              const wi = t.work_instruction;
              const expanded = expandedTask === t.id;
              return (
                <View key={t.id} style={s.taskBlock}>
                  <View style={s.taskRow}>
                    <Pressable
                      style={s.taskMain}
                      onPress={() => cycleTask(t)}
                      disabled={!canChange || !!busyTask}
                    >
                      <Text style={[s.taskTitle, t.status === 'done' && s.taskDone]}>{t.title}</Text>
                      {t.description ? <Text style={s.taskDesc}>{t.description}</Text> : null}
                      {/* Tags: WI available / evidence status */}
                      <View style={s.tagRow}>
                        {wi ? (
                          <Pressable onPress={() => setExpandedTask(expanded ? null : t.id)} hitSlop={6}>
                            <Text style={s.wiTag}>{expanded ? '▾ Work instruction' : '▸ Work instruction'}</Text>
                          </Pressable>
                        ) : null}
                        {t.evidence_required ? (
                          <Text style={[s.evTag, t.has_evidence ? s.evTagOk : s.evTagNeed]}>
                            {t.has_evidence ? '✓ Photo attached' : '● Photo required'}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                    {busyTask === t.id ? (
                      <ActivityIndicator color="#c9a063" />
                    ) : (
                      <View style={[s.statusPill, { borderColor: STATUS_COLOR[t.status] ?? '#555' }]}>
                        <Text style={[s.statusPillText, { color: STATUS_COLOR[t.status] ?? '#888' }]}>
                          {STATUS_LABEL[t.status] ?? t.status}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Evidence Capture shortcut */}
                  {t.evidence_required && !t.has_evidence ? (
                    <Pressable style={s.captureShortcut} onPress={() => openTaskCapture(t.id)}>
                      <Text style={s.captureShortcutText}>Capture photo for this task ›</Text>
                    </Pressable>
                  ) : null}

                  {/* Work-instruction detail */}
                  {wi && expanded ? (
                    <View style={s.wiPanel}>
                      {wi.title ? <Text style={s.wiTitle}>{wi.title}</Text> : null}
                      {wi.estimated_hours != null ? (
                        <Text style={s.wiMeta}>Est. {wi.estimated_hours} h</Text>
                      ) : null}
                      {wi.description ? <Text style={s.wiText}>{wi.description}</Text> : null}
                      {wi.wi_content ? (
                        <>
                          <Text style={s.wiSubLabel}>{wi.wi_title ?? 'Instructions'}</Text>
                          <Text style={s.wiText}>{wi.wi_content}</Text>
                        </>
                      ) : null}
                      {wi.safety_notes ? (
                        <>
                          <Text style={s.wiSubLabel}>Safety</Text>
                          <Text style={s.wiSafety}>{wi.safety_notes}</Text>
                        </>
                      ) : null}
                      {wi.tools_required ? (
                        <>
                          <Text style={s.wiSubLabel}>Tools</Text>
                          <Text style={s.wiText}>{wi.tools_required}</Text>
                        </>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
          {fc && !canChange ? (
            <Text style={s.readonlyNote}>Status is set by a crew leader.</Text>
          ) : fc && canChange && fc.tasks.length > 0 ? (
            <Text style={s.readonlyNote}>Tap a task to advance its status.</Text>
          ) : null}
        </View>

        {/* Blockers */}
        <View style={s.panel}>
          <Text style={s.panelLabel}>Blockers</Text>
          {fc ? (
            fc.blockers.length === 0 ? (
              <Text style={s.emptyLine}>No blockers.</Text>
            ) : (
              fc.blockers.map((b: FCBlocker) => (
                <View key={b.id} style={s.itemRow}>
                  <Text style={[s.itemDot, b.status === 'resolved' && s.itemDotResolved]}>
                    {b.status === 'resolved' ? '✓' : '▲'}
                  </Text>
                  <Text style={[s.itemText, b.status === 'resolved' && s.taskDone]}>
                    {b.description}
                  </Text>
                </View>
              ))
            )
          ) : (
            <Text style={s.needConn}>Reconnect to raise or view blockers.</Text>
          )}
          {fc ? (
            <View style={s.inputRow}>
              <TextInput
                style={s.input}
                value={blockerText}
                onChangeText={setBlockerText}
                placeholder="Raise a blocker…"
                placeholderTextColor="#444"
                multiline
              />
              <Pressable
                style={[s.sendBtn, (!blockerText.trim() || submitting) && s.sendBtnDisabled]}
                onPress={submitBlocker}
                disabled={!blockerText.trim() || !!submitting}
              >
                {submitting === 'blocker'
                  ? <ActivityIndicator color="#0a0a0a" size="small" />
                  : <Text style={s.sendBtnText}>Raise</Text>}
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Questions */}
        <View style={s.panel}>
          <Text style={s.panelLabel}>Questions</Text>
          {fc ? (
            fc.questions.length === 0 ? (
              <Text style={s.emptyLine}>No open questions.</Text>
            ) : (
              fc.questions.map((q: FCQuestion) => (
                <View key={q.id} style={s.itemRow}>
                  <Text style={[s.itemDot, q.status === 'answered' && s.itemDotResolved]}>
                    {q.status === 'answered' ? '✓' : '?'}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={s.itemText}>{q.body}</Text>
                    {q.answer ? <Text style={s.answerText}>{q.answer}</Text> : null}
                  </View>
                </View>
              ))
            )
          ) : (
            <Text style={s.needConn}>Reconnect to ask or view questions.</Text>
          )}
          {fc ? (
            <View style={s.inputRow}>
              <TextInput
                style={s.input}
                value={questionText}
                onChangeText={setQuestionText}
                placeholder="Ask the office…"
                placeholderTextColor="#444"
                multiline
              />
              <Pressable
                style={[s.sendBtn, (!questionText.trim() || submitting) && s.sendBtnDisabled]}
                onPress={submitQuestion}
                disabled={!questionText.trim() || !!submitting}
              >
                {submitting === 'question'
                  ? <ActivityIndicator color="#0a0a0a" size="small" />
                  : <Text style={s.sendBtnText}>Ask</Text>}
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Team */}
        {team.length > 0 ? (
          <View style={s.panel}>
            <Text style={s.panelLabel}>Team</Text>
            {team.map((mMember) => (
              <View key={mMember.employee_id} style={s.teamRow}>
                <Text style={s.teamName}>{mMember.name ?? '—'}</Text>
                {mMember.position ? <Text style={s.teamPos}>{mMember.position}</Text> : null}
              </View>
            ))}
          </View>
        ) : null}

        {/* Site protocol — now real (property known_conditions / jurisdiction / utilities) */}
        <View style={[s.panel, !protocol && s.panelMuted]}>
          <Text style={s.panelLabel}>Site protocol</Text>
          {protocol ? (
            <>
              {protocol.known_conditions ? (
                <Text style={s.protoLine}>
                  <Text style={s.protoKey}>Known conditions  </Text>{protocol.known_conditions}
                </Text>
              ) : null}
              {protocol.jurisdiction ? (
                <Text style={s.protoLine}>
                  <Text style={s.protoKey}>Jurisdiction  </Text>{protocol.jurisdiction}
                </Text>
              ) : null}
              {protocol.utility_providers ? (
                <Text style={s.protoLine}>
                  <Text style={s.protoKey}>Utilities  </Text>{protocol.utility_providers}
                </Text>
              ) : null}
            </>
          ) : (
            <Text style={s.deferred}>No site protocol on file for this job.</Text>
          )}
        </View>

        {rowError ? <Text style={s.rowError}>{rowError}</Text> : null}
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
  topActions: { flexDirection: 'row', gap: 8 },
  topAction: {
    borderWidth: 1, borderColor: '#2a2410', backgroundColor: '#100d06',
    borderRadius: 8, paddingVertical: 5, paddingHorizontal: 12,
  },
  topActionText: { color: '#c9a063', fontSize: 12, fontWeight: '600', letterSpacing: 0.5 },
  body: { padding: 20, paddingBottom: 64 },
  jobName: { fontSize: 24, fontWeight: '700', color: '#e8e8e8', letterSpacing: 0.2 },
  projNo: { fontSize: 12, color: '#555', marginTop: 3 },
  when: { fontSize: 13, color: '#4ea1ff', marginTop: 8 },

  offlineChip: {
    marginTop: 12,
    backgroundColor: '#0a1420',
    borderWidth: 1, borderColor: '#1d3a5c',
    borderRadius: 8, paddingVertical: 7, paddingHorizontal: 12,
  },
  offlineChipText: { color: '#7db3e8', fontSize: 12 },

  panel: {
    backgroundColor: '#0e0e0e',
    borderWidth: 1, borderColor: '#1a1a1a',
    borderRadius: 14, padding: 16, marginTop: 16,
  },
  panelMuted: { opacity: 0.75 },
  panelLabel: {
    fontSize: 10, fontWeight: '700', color: '#555',
    letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 10,
  },
  scopeDesc: { fontSize: 15, color: '#cfcfcf', lineHeight: 22 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 12, gap: 10 },
  priceVal: { fontSize: 20, fontWeight: '700', color: '#c9a063' },
  priceType: { fontSize: 12, color: '#666', textTransform: 'uppercase', letterSpacing: 1 },
  clientName: { fontSize: 17, fontWeight: '600', color: '#e8e8e8', marginBottom: 4 },
  clientLine: { fontSize: 14, color: '#888', lineHeight: 21 },

  // Tasks
  needConn: { fontSize: 13, color: '#555', lineHeight: 20 },
  emptyLine: { fontSize: 14, color: '#555' },
  taskBlock: { borderBottomWidth: 1, borderBottomColor: '#161616', paddingVertical: 4 },
  taskRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 8, gap: 12,
  },
  taskMain: { flex: 1 },
  taskTitle: { fontSize: 15, color: '#d8d8d8', lineHeight: 20 },
  taskDone: { color: '#4a4a4a', textDecorationLine: 'line-through' },
  taskDesc: { fontSize: 12, color: '#5a5a5a', marginTop: 2 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 },
  wiTag: { fontSize: 12, color: '#4ea1ff' },
  evTag: { fontSize: 12, fontWeight: '600' },
  evTagNeed: { color: '#e0803a' },
  evTagOk: { color: '#5db55d' },
  captureShortcut: {
    alignSelf: 'flex-start', marginBottom: 8, marginTop: 2,
    backgroundColor: '#140d06', borderWidth: 1, borderColor: '#2a2410',
    borderRadius: 8, paddingVertical: 7, paddingHorizontal: 12,
  },
  captureShortcutText: { color: '#c9a063', fontSize: 13, fontWeight: '600' },
  wiPanel: {
    backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#1c2733',
    borderRadius: 10, padding: 12, marginBottom: 10,
  },
  wiTitle: { fontSize: 14, fontWeight: '700', color: '#e0e0e0', marginBottom: 2 },
  wiMeta: { fontSize: 11, color: '#4ea1ff', marginBottom: 8 },
  wiSubLabel: {
    fontSize: 10, color: '#555', letterSpacing: 1, textTransform: 'uppercase',
    marginTop: 10, marginBottom: 4,
  },
  wiText: { fontSize: 13, color: '#bfbfbf', lineHeight: 19 },
  wiSafety: { fontSize: 13, color: '#e0803a', lineHeight: 19 },
  statusPill: {
    borderWidth: 1, borderRadius: 20, paddingVertical: 4, paddingHorizontal: 10,
  },
  statusPillText: { fontSize: 11, fontWeight: '600', letterSpacing: 0.3 },
  readonlyNote: { fontSize: 11, color: '#3a3a3a', marginTop: 10, fontStyle: 'italic' },

  // Blockers / questions
  itemRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#161616',
  },
  itemDot: { fontSize: 13, color: '#e0803a', marginTop: 1, width: 16, textAlign: 'center' },
  itemDotResolved: { color: '#5db55d' },
  itemText: { flex: 1, fontSize: 14, color: '#bfbfbf', lineHeight: 20 },
  answerText: { fontSize: 13, color: '#7db3e8', marginTop: 4, lineHeight: 19 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 12 },
  input: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    borderWidth: 1, borderColor: '#242424', borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 9,
    color: '#e0e0e0', fontSize: 14, maxHeight: 92,
  },
  sendBtn: {
    backgroundColor: '#c9a063', borderRadius: 10,
    paddingHorizontal: 16, height: 38, minWidth: 60,
    alignItems: 'center', justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.4 },
  sendBtnText: { color: '#0a0a0a', fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },

  // Team
  teamRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#161616',
  },
  teamName: { fontSize: 15, color: '#cfcfcf' },
  teamPos: { fontSize: 11, color: '#555', letterSpacing: 1, textTransform: 'uppercase' },

  // Protocol
  protoLine: { fontSize: 14, color: '#bfbfbf', lineHeight: 22, marginBottom: 4 },
  protoKey: { color: '#666', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 },
  deferred: { fontSize: 13, color: '#555', lineHeight: 20 },

  rowError: { color: '#e05555', fontSize: 13, marginTop: 16, textAlign: 'center' },
});
