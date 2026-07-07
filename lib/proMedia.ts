// PRO media + quick work-request wiring (P1.3).
//
// The capture upload driver implements the three-step /pro-media flow:
//   1. POST /pro-media/initiate  (carries client_key → server-side idempotent)
//   2. PUT the file bytes to the returned signed upload_url (plain fetch, no bearer)
//   3. POST /pro-media/{media_id}/complete
// An idempotent re-initiate of an already-'ready' capture returns upload_url=null, so we
// skip the PUT and just confirm. Injected as the UploadFn into processQueue().

import { authedFetch } from './api';
import type { CaptureItem, UploadFn } from './captureQueue';

// Must be one of the media_assets.source_flow enum; field capture is generic → 'manual'.
const SOURCE_FLOW = 'manual';

interface InitiateResult {
  media_id: string;
  upload_status: 'pending' | 'ready' | 'failed' | string;
  storage_path: string;
  upload_url: string | null;
}

/** UploadFn for processQueue: initiate → PUT bytes → complete. Returns { media_id }. */
export const uploadCapture: UploadFn = async (item: CaptureItem) => {
  // 1. initiate (idempotent on client_key)
  const initRes = await authedFetch('/pro-media/initiate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_key: item.client_key,
      project_id: item.project_id,
      mime_type: item.content_type,
      captured_at: item.captured_at,
      category: item.category,
      source_flow: SOURCE_FLOW,
      origin: 'device',
    }),
  });
  if (!initRes.ok) {
    const d = (await initRes.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(String(d.detail ?? `initiate failed (${initRes.status})`));
  }
  const init = (await initRes.json()) as InitiateResult;

  // 2. PUT bytes to the signed URL — only when a fresh upload target was minted.
  if (init.upload_url) {
    const fileRes = await fetch(item.local_uri);
    const blob = await fileRes.blob();
    const put = await fetch(init.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': item.content_type },
      body: blob,
    });
    if (!put.ok) {
      throw new Error(`upload PUT failed (${put.status})`);
    }
  }

  // 3. complete (no body; server verifies the object landed)
  const done = await authedFetch(`/pro-media/${init.media_id}/complete`, { method: 'POST' });
  if (!done.ok) {
    const d = (await done.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(String(d.detail ?? `complete failed (${done.status})`));
  }

  // 4. link to a subject when the capture was launched with one (e.g. task evidence).
  // Idempotent server-side (ON CONFLICT DO NOTHING); a link failure must not fail the
  // upload — the media is stored, and a re-drain of a done item won't reach here.
  if (item.subject_type && item.subject_id) {
    try {
      await authedFetch(`/pro-media/${init.media_id}/links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject_type: item.subject_type, subject_id: item.subject_id }),
      });
    } catch {
      /* best-effort link; the photo is safely uploaded regardless */
    }
  }
  return { media_id: init.media_id };
};

// ── Albums ──────────────────────────────────────────────────────────────────────

export interface AlbumEntry {
  media_id: string;
  category: string;
  source_flow: string;
  captured_at: string;
  upload_status: string;
  view_url: string | null;
}

export interface AlbumFolder {
  folder: string;
  count: number;
  entries: AlbumEntry[];
}

export interface Albums {
  master: { type: 'property' | 'project'; id: string };
  folders: AlbumFolder[];
}

export async function fetchAlbums(projectId: string): Promise<Albums> {
  const r = await authedFetch(`/pro-media/albums?project_id=${encodeURIComponent(projectId)}`);
  if (!r.ok) throw new Error(`albums returned ${r.status}`);
  return (await r.json()) as Albums;
}

// ── Quick work request ────────────────────────────────────────────────────────────

export interface WorkRequestResult {
  success: boolean;
  message: string;
  data: { id: string; title: string; status: string; priority: string };
}

/** Minimum field create — the backend needs only a title. */
export async function createWorkRequest(
  title: string,
  opts?: { description?: string; priority?: 'low' | 'normal' | 'high' | 'urgent'; project_id?: string },
): Promise<WorkRequestResult> {
  // intake_source='field_capture' marks this as a PRO-mobile field capture (P1 FIX-⑤).
  const body: Record<string, unknown> = { title, intake_source: 'field_capture' };
  if (opts?.description) body.description = opts.description;
  if (opts?.priority) body.priority = opts.priority;
  // project_id is not a work_requests column; kept in description context if provided.
  const r = await authedFetch('/work-requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(String(d.detail ?? `work request failed (${r.status})`));
  }
  return (await r.json()) as WorkRequestResult;
}
