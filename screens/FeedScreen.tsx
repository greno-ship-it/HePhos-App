// Feed (P1.4b) — the company/crew comms feed with acknowledgements. Safety alerts stand
// out and demand acknowledgement; company announcements are compose-gated server-side
// (a floor user gets an honest 403 if they try). Reads are live; offline shows a note.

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
import { ackPost, composePost, fetchFeed, fetchRooms } from '../lib/comms';
import type { FeedPost, Room } from '../lib/comms';

interface Props {
  onBack: () => void;
}

type State = 'loading' | 'ready' | 'offline';

function fmtWhen(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString([], {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function FeedScreen({ onBack }: Props) {
  const [state, setState] = useState<State>('loading');
  const [rooms, setRooms] = useState<Room[]>([{ room_key: 'company', label: 'Company' }]);
  const [room, setRoom] = useState('company');
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [unacked, setUnacked] = useState(0);
  const [busyAck, setBusyAck] = useState<string | null>(null);

  const [composeBody, setComposeBody] = useState('');
  const [safety, setSafety] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (which: string) => {
    try {
      const feed = await fetchFeed(which);
      setPosts(feed.posts);
      setUnacked(feed.unacked);
      setState('ready');
    } catch {
      setState('offline');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rs = await fetchRooms();
        if (!cancelled) setRooms(rs);
      } catch {
        /* keep default company room */
      }
      if (!cancelled) await load('company');
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function switchRoom(rk: string) {
    setRoom(rk);
    setState('loading');
    await load(rk);
  }

  async function acknowledge(post: FeedPost) {
    if (busyAck) return;
    setBusyAck(post.id);
    setError('');
    try {
      await ackPost(post.id);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, acked_by_me: true, needs_my_ack: false, ack_count: p.ack_count + 1 }
            : p,
        ),
      );
      setUnacked((n) => Math.max(0, n - 1));
    } catch (e) {
      setError(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : e instanceof Error ? e.message : 'Could not acknowledge.',
      );
    } finally {
      setBusyAck(null);
    }
  }

  async function submitPost() {
    const body = composeBody.trim();
    if (!body || posting) return;
    setPosting(true);
    setError('');
    try {
      await composePost({ body, kind: safety ? 'safety_alert' : 'post', room });
      setComposeBody('');
      setSafety(false);
      await load(room);
    } catch (e) {
      setError(
        e instanceof AuthError ? 'Session expired — sign out and back in.'
        : e instanceof Error ? e.message : 'Could not post.',
      );
    } finally {
      setPosting(false);
    }
  }

  return (
    <View style={s.root}>
      <View style={s.topBar}>
        <Pressable style={s.backBtn} onPress={onBack} hitSlop={12}>
          <Text style={s.backText}>‹ Home</Text>
        </Pressable>
        <Text style={s.title}>FEED</Text>
        {unacked > 0 ? (
          <View style={s.unackedPill}><Text style={s.unackedText}>{unacked}</Text></View>
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      {/* Room switcher */}
      {rooms.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.roomBar} contentContainerStyle={s.roomBarInner}>
          {rooms.map((r) => (
            <Pressable
              key={r.room_key}
              style={[s.roomChip, room === r.room_key && s.roomChipActive]}
              onPress={() => switchRoom(r.room_key)}
            >
              <Text style={[s.roomChipText, room === r.room_key && s.roomChipTextActive]}>{r.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {state === 'loading' ? (
          <ActivityIndicator color="#c9a063" style={{ marginTop: 40 }} />
        ) : state === 'offline' ? (
          <Text style={s.offline}>Reconnect to see the feed.</Text>
        ) : posts.length === 0 ? (
          <Text style={s.offline}>No posts yet.</Text>
        ) : (
          posts.map((p) => {
            const isSafety = p.kind === 'safety_alert';
            return (
              <View key={p.id} style={[s.post, isSafety && s.postSafety]}>
                <View style={s.postHead}>
                  <Text style={[s.author, isSafety && s.authorSafety]}>
                    {isSafety ? '⚠ Safety alert' : (p.author_name ?? 'Teammate')}
                  </Text>
                  <Text style={s.when}>{fmtWhen(p.created_at)}</Text>
                </View>
                <Text style={s.postBody}>{p.body}</Text>
                <View style={s.postFoot}>
                  {p.require_ack ? (
                    p.acked_by_me ? (
                      <Text style={s.ackedNote}>✓ Acknowledged · {p.ack_count} total</Text>
                    ) : (
                      <Pressable
                        style={[s.ackBtn, busyAck === p.id && s.ackBtnBusy]}
                        onPress={() => acknowledge(p)}
                        disabled={!!busyAck}
                      >
                        {busyAck === p.id
                          ? <ActivityIndicator color="#0a0a0a" size="small" />
                          : <Text style={s.ackBtnText}>Acknowledge</Text>}
                      </Pressable>
                    )
                  ) : (
                    <Text style={s.ackCountMuted}>
                      {p.ack_count > 0 ? `${p.ack_count} acknowledged` : ''}
                    </Text>
                  )}
                </View>
              </View>
            );
          })
        )}

        {error ? <Text style={s.error}>{error}</Text> : null}
      </ScrollView>

      {/* Composer */}
      <View style={s.composer}>
        <View style={s.composeRow}>
          <TextInput
            style={s.input}
            value={composeBody}
            onChangeText={setComposeBody}
            placeholder={safety ? 'Describe the hazard…' : 'Post to the feed…'}
            placeholderTextColor="#444"
            multiline
          />
          <Pressable
            style={[s.sendBtn, (!composeBody.trim() || posting) && s.sendDisabled]}
            onPress={submitPost}
            disabled={!composeBody.trim() || posting}
          >
            {posting ? <ActivityIndicator color="#0a0a0a" size="small" /> : <Text style={s.sendText}>Post</Text>}
          </Pressable>
        </View>
        <Pressable style={s.safetyToggle} onPress={() => setSafety((v) => !v)}>
          <View style={[s.checkbox, safety && s.checkboxOn]}>
            {safety ? <Text style={s.checkMark}>✓</Text> : null}
          </View>
          <Text style={[s.safetyLabel, safety && s.safetyLabelOn]}>
            Safety alert (everyone must acknowledge)
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0a0a' },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#141414',
  },
  backBtn: { paddingVertical: 4, paddingRight: 8, width: 60 },
  backText: { color: '#4ea1ff', fontSize: 15 },
  title: { fontSize: 10, fontWeight: '700', color: '#c9a063', letterSpacing: 3 },
  unackedPill: {
    minWidth: 44, alignItems: 'center',
    backgroundColor: '#3a1414', borderWidth: 1, borderColor: '#5c1d1d',
    borderRadius: 12, paddingVertical: 2, paddingHorizontal: 8,
  },
  unackedText: { color: '#e0803a', fontSize: 12, fontWeight: '800' },

  roomBar: { maxHeight: 48, borderBottomWidth: 1, borderBottomColor: '#141414' },
  roomBarInner: { paddingHorizontal: 14, paddingVertical: 8, gap: 8 },
  roomChip: {
    paddingVertical: 6, paddingHorizontal: 14, borderRadius: 16,
    borderWidth: 1, borderColor: '#242424', backgroundColor: '#0e0e0e',
  },
  roomChipActive: { borderColor: '#c9a063', backgroundColor: '#1a1206' },
  roomChipText: { color: '#777', fontSize: 12 },
  roomChipTextActive: { color: '#c9a063', fontWeight: '700' },

  body: { padding: 16, paddingBottom: 20 },
  offline: { color: '#555', fontSize: 14, textAlign: 'center', marginTop: 40 },

  post: {
    backgroundColor: '#0e0e0e', borderWidth: 1, borderColor: '#1a1a1a',
    borderRadius: 14, padding: 16, marginBottom: 12,
  },
  postSafety: { borderColor: '#5c1d1d', backgroundColor: '#160b0b' },
  postHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 },
  author: { fontSize: 13, fontWeight: '700', color: '#c9a063' },
  authorSafety: { color: '#e0803a' },
  when: { fontSize: 11, color: '#555' },
  postBody: { fontSize: 15, color: '#d8d8d8', lineHeight: 22 },
  postFoot: { marginTop: 12, flexDirection: 'row', alignItems: 'center' },
  ackBtn: {
    backgroundColor: '#e0803a', borderRadius: 9,
    paddingVertical: 8, paddingHorizontal: 18,
  },
  ackBtnBusy: { opacity: 0.6 },
  ackBtnText: { color: '#0a0a0a', fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  ackedNote: { color: '#5db55d', fontSize: 13 },
  ackCountMuted: { color: '#555', fontSize: 12 },

  error: { color: '#e05555', fontSize: 13, textAlign: 'center', marginTop: 10 },

  composer: { borderTopWidth: 1, borderTopColor: '#141414', padding: 12, backgroundColor: '#0a0a0a' },
  composeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: {
    flex: 1, backgroundColor: '#0e0e0e',
    borderWidth: 1, borderColor: '#242424', borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 9, color: '#e0e0e0', fontSize: 14, maxHeight: 96,
  },
  sendBtn: {
    backgroundColor: '#c9a063', borderRadius: 10,
    paddingHorizontal: 16, height: 38, minWidth: 56, alignItems: 'center', justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
  sendText: { color: '#0a0a0a', fontWeight: '800', fontSize: 13 },
  safetyToggle: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 8 },
  checkbox: {
    width: 18, height: 18, borderRadius: 4, borderWidth: 1, borderColor: '#3a3a3a',
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: '#e0803a', borderColor: '#e0803a' },
  checkMark: { color: '#0a0a0a', fontSize: 12, fontWeight: '900' },
  safetyLabel: { color: '#666', fontSize: 12 },
  safetyLabelOn: { color: '#e0803a' },
});
