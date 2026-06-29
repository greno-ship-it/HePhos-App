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
import { AuthError, authedFetch } from '../../lib/api';

const ORG = 'beam-and-stone';

// ── Types ─────────────────────────────────────────────────────────────────────

type EqLoadState = 'loading' | 'ready' | 'error';
type Verb = 'find' | 'checkout' | 'van';

interface Equipment {
  id: string;
  name: string;
  asset_tag: string | null;
  category: string | null;
  is_container: boolean;
  container_id: string | null;
  status: string;
  assigned_to_employee_id: string | null;
  condition_rating: number | null;
}

interface Employee {
  employee_id: string;
  full_name: string;
  position: string | null;
}

interface Props {
  employee: Employee | null;
  isClockedIn: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function unwrapList<T>(body: unknown): T[] {
  if (body && typeof body === 'object' && 'data' in body) {
    const d = (body as { data: unknown }).data;
    return Array.isArray(d) ? (d as T[]) : [];
  }
  return [];
}

function categoryLabel(c: string | null): string {
  if (!c) return '';
  return c.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

function isCheckedOut(eq: Equipment): boolean {
  return eq.assigned_to_employee_id != null;
}

// ── StatusPip ─────────────────────────────────────────────────────────────────

function StatusPip({ status }: { status: string }) {
  const color =
    status === 'active'    ? '#4ade80'
    : status === 'in_repair' ? '#fbbf24'
    : status === 'lost'      ? '#e05555'
    : '#444';
  return <View style={[pip.dot, { backgroundColor: color }]} />;
}
const pip = StyleSheet.create({
  dot: { width: 8, height: 8, borderRadius: 4 },
});

// ── ConditionPicker ───────────────────────────────────────────────────────────

function ConditionPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (v: number) => void;
}) {
  return (
    <View style={cp.row}>
      <Text style={cp.label}>Condition</Text>
      <View style={cp.dots}>
        {[1, 2, 3, 4, 5].map(n => (
          <Pressable
            key={n}
            style={[cp.dot, value === n && cp.dotActive]}
            onPress={() => onChange(n)}
          >
            <Text style={[cp.dotText, value === n && cp.dotTextActive]}>{n}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const cp = StyleSheet.create({
  row:  { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 12 },
  label: { fontSize: 12, color: '#555', letterSpacing: 0.5, width: 72 },
  dots: { flexDirection: 'row', gap: 8 },
  dot: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: '#161616', borderWidth: 1, borderColor: '#2a2a2a',
    alignItems: 'center', justifyContent: 'center',
  },
  dotActive:     { backgroundColor: '#c9a063', borderColor: '#c9a063' },
  dotText:       { fontSize: 15, color: '#555', fontWeight: '600' },
  dotTextActive: { color: '#0a0a0a' },
});

// ── EquipmentSection ──────────────────────────────────────────────────────────

export function EquipmentSection({ employee, isClockedIn }: Props) {
  const [loadState, setLoadState]       = useState<EqLoadState>('loading');
  const [errorMsg, setErrorMsg]         = useState('');
  const [allEquipment, setAllEquipment] = useState<Equipment[]>([]);
  const [verb, setVerb]                 = useState<Verb>('find');

  // Find state
  const [findQuery, setFindQuery]           = useState('');
  const [findSelected, setFindSelected]     = useState<Equipment | null>(null);
  const [locationWalk, setLocationWalk]     = useState<Equipment[]>([]);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError]   = useState('');

  // Checkout state
  const [coQuery, setCoQuery]               = useState('');
  const [coSelected, setCoSelected]         = useState<Equipment | null>(null);
  const [coCondition, setCoCondition]       = useState<number | null>(null);
  const [ciCondition, setCiCondition]       = useState<number | null>(null);
  const [mutationBusy, setMutationBusy]     = useState(false);
  const [mutationError, setMutationError]   = useState('');
  const [mutationSuccess, setMutationSuccess] = useState('');

  // Van state
  const [vanSelected, setVanSelected]         = useState<Equipment | null>(null);
  const [contents, setContents]               = useState<Equipment[]>([]);
  const [contentsLoading, setContentsLoading] = useState(false);
  const [contentsError, setContentsError]     = useState('');

  // ── Initial load ─────────────────────────────────────────────────────────────

  useEffect(() => { loadEquipment(); }, []);

  async function loadEquipment() {
    setLoadState('loading');
    setErrorMsg('');
    try {
      const res = await authedFetch(`/equipment?organization_id=${ORG}&limit=500`);
      if (!res.ok) {
        setErrorMsg(`Failed to load equipment (${res.status})`);
        setLoadState('error');
        return;
      }
      setAllEquipment(unwrapList<Equipment>(await res.json()));
      setLoadState('ready');
    } catch (e) {
      setErrorMsg(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : e instanceof Error   ? e.message
        : 'No connection — check your network',
      );
      setLoadState('error');
    }
  }

  // ── Single mutation chokepoint ────────────────────────────────────────────────
  // Future offline-write engine wraps this one function.
  async function equipmentMutation(
    type: 'check-out' | 'check-in',
    id: string,
    payload: Record<string, unknown>,
  ): Promise<boolean> {
    setMutationBusy(true);
    setMutationError('');
    setMutationSuccess('');
    try {
      const res = await authedFetch(`/equipment/${id}/${type}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as Record<string, unknown>;
        setMutationError(String(body.detail ?? `${type} failed (${res.status})`));
        return false;
      }
      // Refresh list so status reflects the write
      const listRes = await authedFetch(`/equipment?organization_id=${ORG}&limit=500`);
      if (listRes.ok) {
        const updated = unwrapList<Equipment>(await listRes.json());
        setAllEquipment(updated);
        if (coSelected) {
          const fresh = updated.find(e => e.id === coSelected.id);
          if (fresh) setCoSelected(fresh);
        }
      }
      setMutationSuccess(type === 'check-out' ? 'Checked out ✓' : 'Checked in ✓');
      return true;
    } catch (e) {
      setMutationError(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : e instanceof Error   ? e.message
        : 'No connection — try again',
      );
      return false;
    } finally {
      setMutationBusy(false);
    }
  }

  // ── Location fetch ────────────────────────────────────────────────────────────

  async function loadLocation(eq: Equipment) {
    setFindSelected(eq);
    setLocationWalk([]);
    setLocationLoading(true);
    setLocationError('');
    try {
      const res = await authedFetch(`/equipment/${eq.id}/location`);
      if (!res.ok) { setLocationError(`Location failed (${res.status})`); return; }
      setLocationWalk(unwrapList<Equipment>(await res.json()));
    } catch (e) {
      setLocationError(
        e instanceof AuthError ? 'Session expired.'
        : e instanceof Error   ? e.message
        : 'No connection',
      );
    } finally {
      setLocationLoading(false);
    }
  }

  // ── Contents fetch ────────────────────────────────────────────────────────────

  async function loadContents(container: Equipment) {
    setVanSelected(container);
    setContents([]);
    setContentsLoading(true);
    setContentsError('');
    try {
      const res = await authedFetch(`/equipment/${container.id}/contents`);
      if (!res.ok) { setContentsError(`Contents failed (${res.status})`); return; }
      setContents(unwrapList<Equipment>(await res.json()));
    } catch (e) {
      setContentsError(
        e instanceof AuthError ? 'Session expired.'
        : e instanceof Error   ? e.message
        : 'No connection',
      );
    } finally {
      setContentsLoading(false);
    }
  }

  // ── Loading / error ───────────────────────────────────────────────────────────

  if (loadState === 'loading') {
    return (
      <View style={s.centered}>
        <ActivityIndicator color="#c9a063" size="large" />
        <Text style={s.loadingLabel}>Loading equipment…</Text>
      </View>
    );
  }

  if (loadState === 'error') {
    return (
      <View style={s.centered}>
        <Text style={s.sectionTag}>EQUIPMENT</Text>
        <Text style={s.errorText}>{errorMsg}</Text>
        <Pressable style={s.retryBtn} onPress={loadEquipment}>
          <Text style={s.retryText}>Try Again</Text>
        </Pressable>
      </View>
    );
  }

  // ── Derived lists ─────────────────────────────────────────────────────────────

  const findResults = findQuery.trim()
    ? allEquipment.filter(e =>
        e.name.toLowerCase().includes(findQuery.toLowerCase()) ||
        (e.asset_tag ?? '').toLowerCase().includes(findQuery.toLowerCase()) ||
        (e.category ?? '').toLowerCase().includes(findQuery.toLowerCase()),
      )
    : allEquipment;

  const coResults = coQuery.trim()
    ? allEquipment.filter(e =>
        e.name.toLowerCase().includes(coQuery.toLowerCase()) ||
        (e.asset_tag ?? '').toLowerCase().includes(coQuery.toLowerCase()),
      )
    : allEquipment;

  const containerList = allEquipment.filter(e => e.is_container);

  function switchVerb(v: Verb) {
    setVerb(v);
    if (v !== 'find')     { setFindSelected(null); setLocationWalk([]); }
    if (v !== 'checkout') { setCoSelected(null); setMutationError(''); setMutationSuccess(''); }
    if (v !== 'van')      { setVanSelected(null); setContents([]); }
  }

  const VERB_LABELS: Record<Verb, string> = {
    find:     'Find',
    checkout: 'Check Out/In',
    van:      'My Van',
  };

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <View style={s.root}>

      {/* ── Verb tabs ─────────────────────────────────────────────────────── */}
      <View style={s.verbTabs}>
        {(['find', 'checkout', 'van'] as Verb[]).map(v => (
          <Pressable
            key={v}
            style={[s.verbTab, verb === v && s.verbTabActive]}
            onPress={() => switchVerb(v)}
          >
            <Text style={[s.verbTabText, verb === v && s.verbTabTextActive]}>
              {VERB_LABELS[v]}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* ══ FIND ══════════════════════════════════════════════════════════════ */}
      {verb === 'find' && (
        findSelected ? (
          <ScrollView
            style={s.flex1}
            contentContainerStyle={s.detailContent}
            keyboardShouldPersistTaps="handled"
          >
            <Pressable
              style={s.backRow}
              onPress={() => { setFindSelected(null); setLocationWalk([]); }}
            >
              <Text style={s.backText}>‹  Back to list</Text>
            </Pressable>

            <Text style={s.detailName}>{findSelected.name}</Text>
            <View style={s.detailMeta}>
              {findSelected.asset_tag
                ? <Text style={s.detailTag}>{findSelected.asset_tag}</Text>
                : null}
              {findSelected.category
                ? <Text style={s.detailCat}>{categoryLabel(findSelected.category)}</Text>
                : null}
            </View>

            <Text style={s.blockLabel}>WHERE IS IT?</Text>

            {locationLoading ? (
              <ActivityIndicator color="#c9a063" style={s.subLoader} />
            ) : locationError ? (
              <Text style={s.errorText}>{locationError}</Text>
            ) : locationWalk.length === 0 ? (
              <Text style={s.noData}>No location data</Text>
            ) : (
              <>
                {/* Breadcrumb — innermost (the item itself) → outermost container */}
                <View style={s.breadcrumb}>
                  {locationWalk.map((item, i) => (
                    <View key={item.id} style={s.crumbStep}>
                      <Text style={[s.crumbText, i === 0 && s.crumbFirst]}>
                        {item.name}
                      </Text>
                      {i < locationWalk.length - 1 && (
                        <Text style={s.crumbArrow}> › </Text>
                      )}
                    </View>
                  ))}
                </View>

                <View style={s.infoRow}>
                  <Text style={s.infoLabel}>Assigned to</Text>
                  <Text style={s.infoValue}>
                    {findSelected.assigned_to_employee_id ?? '—'}
                  </Text>
                </View>
              </>
            )}
          </ScrollView>
        ) : (
          <View style={s.flex1}>
            <TextInput
              style={s.searchInput}
              placeholder="Search tools, trucks, vans…"
              placeholderTextColor="#444"
              value={findQuery}
              onChangeText={setFindQuery}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
            />
            <ScrollView style={s.flex1} keyboardShouldPersistTaps="handled">
              {findResults.length === 0
                ? <Text style={s.noData}>No equipment found</Text>
                : findResults.map(eq => (
                  <Pressable key={eq.id} style={s.row} onPress={() => loadLocation(eq)}>
                    <View style={s.rowLeft}>
                      <Text style={s.rowName}>{eq.name}</Text>
                      {eq.asset_tag ? <Text style={s.rowSub}>{eq.asset_tag}</Text> : null}
                    </View>
                    <View style={s.rowRight}>
                      <StatusPip status={eq.status} />
                      <Text style={s.rowArrow}>›</Text>
                    </View>
                  </Pressable>
                ))
              }
            </ScrollView>
          </View>
        )
      )}

      {/* ══ CHECK OUT / IN ════════════════════════════════════════════════════ */}
      {verb === 'checkout' && (
        coSelected ? (
          <ScrollView
            style={s.flex1}
            contentContainerStyle={s.detailContent}
            keyboardShouldPersistTaps="handled"
          >
            <Pressable
              style={s.backRow}
              onPress={() => {
                setCoSelected(null);
                setMutationError('');
                setMutationSuccess('');
                setCoCondition(null);
                setCiCondition(null);
              }}
            >
              <Text style={s.backText}>‹  Back to list</Text>
            </Pressable>

            <Text style={s.detailName}>{coSelected.name}</Text>
            <View style={s.detailMeta}>
              {coSelected.asset_tag
                ? <Text style={s.detailTag}>{coSelected.asset_tag}</Text>
                : null}
              {coSelected.category
                ? <Text style={s.detailCat}>{categoryLabel(coSelected.category)}</Text>
                : null}
            </View>

            <View style={s.statusRow}>
              <StatusPip status={coSelected.status} />
              <Text style={[s.statusBadge, isCheckedOut(coSelected) && s.statusBadgeOut]}>
                {isCheckedOut(coSelected) ? 'CHECKED OUT' : 'AVAILABLE'}
              </Text>
            </View>

            {isCheckedOut(coSelected) && coSelected.assigned_to_employee_id ? (
              <View style={s.infoRow}>
                <Text style={s.infoLabel}>Held by</Text>
                <Text style={s.infoValue}>{coSelected.assigned_to_employee_id}</Text>
              </View>
            ) : null}

            {mutationSuccess ? (
              <View style={s.successCard}>
                <Text style={s.successText}>{mutationSuccess}</Text>
              </View>
            ) : null}

            {mutationError ? (
              <View style={s.errorCard}>
                <Text style={s.errorCardText}>{mutationError}</Text>
              </View>
            ) : null}

            {/* Check-out form */}
            {!isCheckedOut(coSelected) && !mutationSuccess && (
              <View style={s.formBlock}>
                <Text style={s.blockLabel}>CHECK OUT</Text>

                {employee ? (
                  <View style={s.prefilledRow}>
                    <Text style={s.prefilledLabel}>Assignee</Text>
                    <Text style={s.prefilledValue}>{employee.full_name}</Text>
                  </View>
                ) : null}

                {isClockedIn ? (
                  <View style={s.prefilledRow}>
                    <Text style={s.prefilledLabel}>Context</Text>
                    <Text style={[s.prefilledValue, s.prefilledGold]}>Clocked in ✓</Text>
                  </View>
                ) : null}

                <ConditionPicker value={coCondition} onChange={setCoCondition} />

                <Pressable
                  style={[s.actionBtn, mutationBusy && s.btnDisabled]}
                  onPress={() => {
                    const payload: Record<string, unknown> = {};
                    if (employee) payload.assigned_to_employee_id = employee.employee_id;
                    if (coCondition != null) payload.checkout_condition = coCondition;
                    equipmentMutation('check-out', coSelected.id, payload);
                  }}
                  disabled={mutationBusy}
                >
                  {mutationBusy
                    ? <ActivityIndicator color="#0a0a0a" />
                    : <Text style={s.actionBtnText}>CHECK OUT</Text>
                  }
                </Pressable>
              </View>
            )}

            {/* Check-in form */}
            {isCheckedOut(coSelected) && !mutationSuccess && (
              <View style={s.formBlock}>
                <Text style={s.blockLabel}>CHECK IN</Text>
                <ConditionPicker value={ciCondition} onChange={setCiCondition} />
                <Pressable
                  style={[s.actionBtn, s.actionBtnIn, mutationBusy && s.btnDisabled]}
                  onPress={() => {
                    const payload: Record<string, unknown> = {};
                    if (ciCondition != null) payload.checkin_condition = ciCondition;
                    equipmentMutation('check-in', coSelected.id, payload);
                  }}
                  disabled={mutationBusy}
                >
                  {mutationBusy
                    ? <ActivityIndicator color="#c9a063" />
                    : <Text style={[s.actionBtnText, s.actionBtnTextIn]}>CHECK IN</Text>
                  }
                </Pressable>
              </View>
            )}
          </ScrollView>
        ) : (
          <View style={s.flex1}>
            <TextInput
              style={s.searchInput}
              placeholder="Search to check out or in…"
              placeholderTextColor="#444"
              value={coQuery}
              onChangeText={setCoQuery}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
            />
            <ScrollView style={s.flex1} keyboardShouldPersistTaps="handled">
              {coResults.length === 0
                ? <Text style={s.noData}>No equipment found</Text>
                : coResults.map(eq => (
                  <Pressable
                    key={eq.id}
                    style={s.row}
                    onPress={() => {
                      setCoSelected(eq);
                      setMutationError('');
                      setMutationSuccess('');
                      setCoCondition(null);
                      setCiCondition(null);
                    }}
                  >
                    <View style={s.rowLeft}>
                      <Text style={s.rowName}>{eq.name}</Text>
                      {eq.asset_tag ? <Text style={s.rowSub}>{eq.asset_tag}</Text> : null}
                    </View>
                    <View style={s.rowRight}>
                      <StatusPip status={eq.status} />
                      {isCheckedOut(eq) ? <Text style={s.outTag}>OUT</Text> : null}
                      <Text style={s.rowArrow}>›</Text>
                    </View>
                  </Pressable>
                ))
              }
            </ScrollView>
          </View>
        )
      )}

      {/* ══ MY VAN ════════════════════════════════════════════════════════════ */}
      {verb === 'van' && (
        vanSelected ? (
          <View style={s.flex1}>
            <View style={s.vanHeader}>
              <Pressable
                style={s.backRow}
                onPress={() => { setVanSelected(null); setContents([]); }}
              >
                <Text style={s.backText}>‹  Back to containers</Text>
              </Pressable>
              <Text style={s.detailName}>{vanSelected.name}</Text>
              <Text style={s.blockLabel}>CONTENTS</Text>
            </View>

            {contentsLoading ? (
              <ActivityIndicator color="#c9a063" style={s.subLoader} />
            ) : contentsError ? (
              <View style={s.centeredInner}>
                <Text style={s.errorText}>{contentsError}</Text>
              </View>
            ) : contents.length === 0 ? (
              <Text style={s.noData}>Nothing stored here</Text>
            ) : (
              <ScrollView style={s.flex1}>
                {contents.map(item => (
                  <View key={item.id} style={s.row}>
                    <View style={s.rowLeft}>
                      <Text style={s.rowName}>{item.name}</Text>
                      {item.asset_tag ? <Text style={s.rowSub}>{item.asset_tag}</Text> : null}
                    </View>
                    <View style={s.rowRight}>
                      <StatusPip status={item.status} />
                      {isCheckedOut(item) ? <Text style={s.outTag}>OUT</Text> : null}
                    </View>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        ) : (
          <View style={s.flex1}>
            <Text style={s.verbHint}>
              Tap a vehicle or container to see what's inside
            </Text>
            <ScrollView style={s.flex1}>
              {containerList.length === 0
                ? <Text style={s.noData}>No containers registered</Text>
                : containerList.map(c => (
                  <Pressable key={c.id} style={s.row} onPress={() => loadContents(c)}>
                    <View style={s.rowLeft}>
                      <Text style={s.rowName}>{c.name}</Text>
                      {c.category ? <Text style={s.rowSub}>{categoryLabel(c.category)}</Text> : null}
                    </View>
                    <Text style={s.rowArrow}>›</Text>
                  </Pressable>
                ))
              }
            </ScrollView>
          </View>
        )
      )}

    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  flex1: { flex: 1 },

  // Loading / error
  centered: {
    flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32,
  },
  centeredInner: { alignItems: 'center', paddingTop: 20 },
  loadingLabel: { color: '#555', fontSize: 13, marginTop: 14 },
  sectionTag: {
    fontSize: 10, fontWeight: '700', color: '#c9a063',
    letterSpacing: 3, textTransform: 'uppercase', marginBottom: 12,
  },
  errorText: { color: '#c0392b', fontSize: 14, textAlign: 'center', marginBottom: 16 },
  retryBtn: {
    paddingVertical: 12, paddingHorizontal: 28,
    borderRadius: 10, borderWidth: 1, borderColor: '#2a2a2a',
  },
  retryText: { color: '#888', fontSize: 13 },

  // Root
  root: { flex: 1, backgroundColor: '#0a0a0a' },

  // Verb tab bar
  verbTabs: {
    flexDirection: 'row',
    borderBottomWidth: 1, borderBottomColor: '#181818',
  },
  verbTab: {
    flex: 1, paddingVertical: 14, alignItems: 'center',
    borderBottomWidth: 2, borderBottomColor: 'transparent',
  },
  verbTabActive:     { borderBottomColor: '#c9a063' },
  verbTabText:       { fontSize: 11, color: '#444', letterSpacing: 0.5, fontWeight: '600' },
  verbTabTextActive: { color: '#c9a063' },

  // Search input
  searchInput: {
    margin: 12,
    backgroundColor: '#111', borderWidth: 1, borderColor: '#1e1e1e',
    borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14,
    color: '#e8e8e8', fontSize: 15,
  },

  // List rows — 60px min tap target
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 16, paddingHorizontal: 20,
    borderBottomWidth: 1, borderBottomColor: '#0f0f0f',
    minHeight: 60,
  },
  rowLeft:  { flex: 1, marginRight: 12 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowName:  { fontSize: 15, color: '#ddd', fontWeight: '500', marginBottom: 2 },
  rowSub:   { fontSize: 12, color: '#444' },
  rowArrow: { fontSize: 18, color: '#2a2a2a', marginLeft: 2 },
  outTag: {
    fontSize: 9, fontWeight: '700', color: '#e05555',
    letterSpacing: 0.8, paddingHorizontal: 5, paddingVertical: 2,
    borderRadius: 4, borderWidth: 1, borderColor: '#3d1a1a',
    overflow: 'hidden',
  },
  noData: {
    fontSize: 13, color: '#333', textAlign: 'center',
    marginTop: 40, paddingHorizontal: 20,
  },
  verbHint: {
    fontSize: 12, color: '#444', textAlign: 'center',
    paddingVertical: 14, paddingHorizontal: 20,
  },

  // Detail pane (ScrollView contentContainerStyle)
  detailContent: { padding: 20, paddingBottom: 48 },
  backRow:   { paddingVertical: 10, marginBottom: 4 },
  backText:  { fontSize: 14, color: '#c9a063' },
  detailName: { fontSize: 22, fontWeight: '700', color: '#e8e8e8', marginBottom: 8 },
  detailMeta: { flexDirection: 'row', gap: 10, marginBottom: 20, flexWrap: 'wrap' },
  detailTag: {
    fontSize: 11, color: '#888',
    backgroundColor: '#141414', paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 6, overflow: 'hidden',
  },
  detailCat: { fontSize: 11, color: '#555', alignSelf: 'center' },

  blockLabel: {
    fontSize: 10, fontWeight: '700', color: '#333',
    letterSpacing: 2, textTransform: 'uppercase', marginBottom: 14,
  },

  // Breadcrumb
  breadcrumb: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
    marginBottom: 20,
  },
  crumbStep:  { flexDirection: 'row', alignItems: 'center' },
  crumbText:  { fontSize: 16, color: '#777' },
  crumbFirst: { fontSize: 20, color: '#e8e8e8', fontWeight: '600' },
  crumbArrow: { fontSize: 18, color: '#2a2a2a' },

  // Info rows
  infoRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 13, paddingHorizontal: 14,
    backgroundColor: '#111', borderRadius: 10,
    borderWidth: 1, borderColor: '#1a1a1a', marginBottom: 8,
  },
  infoLabel: { fontSize: 11, color: '#444', letterSpacing: 0.3, flex: 1 },
  infoValue: { fontSize: 13, color: '#888' },

  // Status row
  statusRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14,
  },
  statusBadge: {
    fontSize: 11, fontWeight: '700', color: '#3a3a3a', letterSpacing: 1.5,
  },
  statusBadgeOut: { color: '#c9a063' },

  // Success / error cards
  successCard: {
    backgroundColor: '#0a1a0a', borderWidth: 1, borderColor: '#1a3a1a',
    borderRadius: 10, padding: 14, marginBottom: 10,
  },
  successText: { color: '#4ade80', fontSize: 13, textAlign: 'center' },
  errorCard: {
    backgroundColor: '#140606', borderWidth: 1, borderColor: '#3d1a1a',
    borderRadius: 10, padding: 14, marginBottom: 10,
  },
  errorCardText: { color: '#e05555', fontSize: 13, textAlign: 'center' },

  // Form block
  formBlock: {
    marginTop: 20, paddingTop: 20,
    borderTopWidth: 1, borderTopColor: '#141414',
  },
  prefilledRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#111',
  },
  prefilledLabel: { fontSize: 12, color: '#444', width: 80 },
  prefilledValue: { fontSize: 14, color: '#888', flex: 1 },
  prefilledGold:  { color: '#c9a063' },

  // Action buttons
  actionBtn: {
    height: 62, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#c9a063', marginTop: 20,
  },
  actionBtnIn: {
    backgroundColor: '#111', borderWidth: 1, borderColor: '#3a3a3a',
  },
  btnDisabled:    { opacity: 0.45 },
  actionBtnText:    { fontSize: 15, fontWeight: '800', color: '#0a0a0a', letterSpacing: 2 },
  actionBtnTextIn:  { color: '#c9a063' },

  // Van contents header (non-scrollable part)
  vanHeader: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  subLoader: { marginTop: 24 },
});
