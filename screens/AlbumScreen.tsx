// Album (P1.3) — the project's photo folders from /pro-media/albums. Read-only view of
// derived buckets (In-Progress, Safety, Afters, …) with signed thumbnails. Requires
// connectivity (media view URLs are signed + short-lived); offline shows an honest note.

import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchAlbums } from '../lib/proMedia';
import type { Albums } from '../lib/proMedia';

interface Props {
  projectId: string;
  projectName?: string | null;
  onBack: () => void;
}

type State = 'loading' | 'ready' | 'offline';

export function AlbumScreen({ projectId, projectName, onBack }: Props) {
  const [state, setState] = useState<State>('loading');
  const [albums, setAlbums] = useState<Albums | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchAlbums(projectId);
        if (cancelled) return;
        setAlbums(data);
        setState('ready');
      } catch {
        if (cancelled) return;
        setState('offline');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const nonEmpty = albums?.folders.filter((f) => f.count > 0) ?? [];

  return (
    <View style={s.root}>
      <View style={s.topBar}>
        <Pressable style={s.backBtn} onPress={onBack} hitSlop={12}>
          <Text style={s.backText}>‹ Back</Text>
        </Pressable>
        <Text style={s.title} numberOfLines={1}>{projectName ?? 'Album'}</Text>
        <View style={{ width: 44 }} />
      </View>

      {state === 'loading' ? (
        <View style={s.centered}>
          <ActivityIndicator color="#c9a063" size="large" />
        </View>
      ) : state === 'offline' ? (
        <View style={s.centered}>
          <Text style={s.offlineText}>Reconnect to view job photos.</Text>
        </View>
      ) : nonEmpty.length === 0 ? (
        <View style={s.centered}>
          <Text style={s.offlineText}>No photos yet for this job.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.body}>
          {nonEmpty.map((folder) => (
            <View key={folder.folder} style={s.folder}>
              <View style={s.folderHeader}>
                <Text style={s.folderName}>{folder.folder}</Text>
                <Text style={s.folderCount}>{folder.count}</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.thumbRow}>
                {folder.entries.map((e) => (
                  <View key={e.media_id} style={s.thumbWrap}>
                    {e.view_url ? (
                      <Image source={{ uri: e.view_url }} style={s.thumb} />
                    ) : (
                      <View style={[s.thumb, s.thumbPending]}>
                        <Text style={s.thumbPendingText}>
                          {e.upload_status === 'ready' ? '—' : '↑'}
                        </Text>
                      </View>
                    )}
                  </View>
                ))}
              </ScrollView>
            </View>
          ))}
        </ScrollView>
      )}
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
  title: { flex: 1, textAlign: 'center', color: '#e8e8e8', fontSize: 15, fontWeight: '600' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  offlineText: { color: '#555', fontSize: 14 },
  body: { padding: 16, paddingBottom: 40 },
  folder: { marginBottom: 22 },
  folderHeader: {
    flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 10,
  },
  folderName: {
    fontSize: 12, fontWeight: '700', color: '#c9a063',
    letterSpacing: 1, textTransform: 'uppercase',
  },
  folderCount: { fontSize: 12, color: '#555' },
  thumbRow: { gap: 8, paddingRight: 8 },
  thumb: { width: 96, height: 96, borderRadius: 10, backgroundColor: '#111' },
  thumbWrap: { borderRadius: 10, overflow: 'hidden' },
  thumbPending: {
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#242424',
  },
  thumbPendingText: { color: '#4ea1ff', fontSize: 20 },
});
