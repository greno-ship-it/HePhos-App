// PRO comms (P1.4b) — company/crew feed + acknowledgements. Types mirror the backend
// api/routers/pro_feed.py. All over authedFetch; a thrown fetch is the offline signal.
// Reads are connectivity-dependent (the feed is live); composes/acks require the network
// and fail honestly.

import { authedFetch } from './api';

export interface Room {
  room_key: string;
  label: string;
}

export interface FeedPost {
  id: string;
  room_key: string;
  kind: 'post' | 'safety_alert' | 'schedule_change' | 'punch_assignment' | string;
  body: string;
  require_ack: boolean;
  author_employee_id: string | null;
  author_name: string | null;
  created_at: string | null;
  ack_count: number;
  acked_by_me: boolean;
  needs_my_ack: boolean;
}

export interface FeedResponse {
  room_key: string;
  posts: FeedPost[];
  unacked: number;
}

export async function fetchRooms(): Promise<Room[]> {
  const r = await authedFetch('/pro-feed/rooms');
  if (!r.ok) throw new Error(`rooms returned ${r.status}`);
  return ((await r.json()) as { rooms: Room[] }).rooms;
}

export async function fetchFeed(room = 'company'): Promise<FeedResponse> {
  const r = await authedFetch(`/pro-feed?room=${encodeURIComponent(room)}`);
  if (!r.ok) throw new Error(`feed returned ${r.status}`);
  return (await r.json()) as FeedResponse;
}

export async function composePost(input: {
  body: string;
  kind?: 'post' | 'safety_alert';
  room?: string;
  require_ack?: boolean;
}): Promise<{ post: FeedPost }> {
  const r = await authedFetch('/pro-feed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'post', room: 'company', require_ack: false, ...input }),
  });
  if (!r.ok) {
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(String(d.detail ?? `Could not post (${r.status})`));
  }
  return (await r.json()) as { post: FeedPost };
}

export async function ackPost(postId: string): Promise<{ ack_count: number }> {
  const r = await authedFetch(`/pro-feed/${postId}/ack`, { method: 'POST' });
  if (!r.ok) {
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(String(d.detail ?? `Could not acknowledge (${r.status})`));
  }
  return (await r.json()) as { ack_count: number };
}
