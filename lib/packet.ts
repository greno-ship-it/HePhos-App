// Work Packet — PURE offline-model core (P1.1).
//
// No react-native / expo imports live here: this module is node-testable and IS
// the cached-render path the offline doctrine requires. `loadPacket` tries the
// network first and, on any failure, falls back to whatever the storage interface
// has cached (cached data is readable forever). `grantExpired` decodes the offline
// grant's `exp` so capture can pause honestly when the grant lapses.
//
// The storage interface is injected (expo-sqlite behind it in lib/packetCache.ts;
// an in-memory stub in the node gate) so nothing native is pulled in here.

// ── Packet shape (mirrors backend api/routers/sync.py sync_packet) ──────────────

export interface ScheduleEntry {
  id: string;
  title: string | null;
  project_id: string | null;
  client_id: string | null;
  property_id: string | null;
  crew_id: string | null;
  start_datetime: string | null;
  end_datetime: string | null;
  status: string | null;
  team_label: string | null;
  notes: string | null;
  start_date: string | null;
}

export interface JobScope {
  description: string | null;
  // Price bytes present ONLY when the caller's depth allows (floor never sees these).
  contract_value?: number | null;
  contract_type?: string | null;
}

export interface ClientCard {
  client_id: string;
  address: string | null;
  city: string | null;
  state: string | null;
  // Depth-shaped: name may be null (floor toggle), contact bytes only at full depth.
  name?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface TeamMember {
  employee_id: string;
  name: string | null;
  position: string | null;
}

export interface JobPacket {
  project_id: string;
  name: string | null;
  project_number: string | null;
  status: string | null;
  property_id: string | null;
  scope: JobScope;
  client_card: ClientCard | null;
  team: TeamMember[];
  site_protocol: unknown | null;
}

export interface Capabilities {
  depths: Record<string, string>;
  grants: string[];
  settings: Record<string, unknown>;
}

export interface WorkPacket {
  generated_at: string;
  employee_id: string;
  capabilities: Capabilities;
  schedule: { today: ScheduleEntry[]; week: ScheduleEntry[] };
  jobs: JobPacket[];
  offline_grant: string;
  offline_grant_expires_at: string;
}

// ── Storage seam ────────────────────────────────────────────────────────────────

export interface PacketStorage {
  getPacket(): Promise<WorkPacket | null>;
  setPacket(packet: WorkPacket): Promise<void>;
}

export type PacketSource = 'network' | 'cache' | 'none';

export interface LoadResult {
  packet: WorkPacket | null;
  source: PacketSource;
  // Present when the network fetch failed (we served cache, or had nothing).
  error?: string;
}

// ── Load: network-else-cache ────────────────────────────────────────────────────

/**
 * Fetch the Work Packet, preferring the network and falling back to cache.
 *
 *   network ok  → store fresh copy, return { source: 'network' }
 *   network err → return cached copy if present    { source: 'cache', error }
 *   network err → nothing cached                    { source: 'none',  error }
 *
 * Pure: `fetchFn` and `storage` are injected, so this runs under node with stubs.
 */
export async function loadPacket(
  fetchFn: () => Promise<WorkPacket>,
  storage: PacketStorage,
): Promise<LoadResult> {
  try {
    const fresh = await fetchFn();
    // Best-effort persist; a cache write failure must not sink a good fetch.
    try {
      await storage.setPacket(fresh);
    } catch {
      /* swallow — we still have the fresh packet in hand */
    }
    return { packet: fresh, source: 'network' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const cached = await storage.getPacket();
    if (cached) {
      return { packet: cached, source: 'cache', error: message };
    }
    return { packet: null, source: 'none', error: message };
  }
}

// ── Grant expiry ────────────────────────────────────────────────────────────────

function base64UrlDecode(seg: string): string {
  const b64 = seg
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(seg.length / 4) * 4, '=');
  // atob exists in the RN (Hermes) runtime and in modern node globals; Buffer is
  // the node fallback. One of the two is always present in our two run targets.
  if (typeof atob === 'function') return atob(b64);
  // eslint-disable-next-line no-undef
  return Buffer.from(b64, 'base64').toString('binary');
}

/**
 * True when the offline grant is absent, malformed, or past its `exp`.
 * Decodes only the JWT payload (no signature check — the server is the authority;
 * the mobile just needs to know when to pause capture). `nowMs` is injectable for
 * deterministic tests.
 */
export function grantExpired(
  grantJwt: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!grantJwt) return true;
  try {
    const seg = grantJwt.split('.')[1];
    if (!seg) return true;
    const payload = JSON.parse(base64UrlDecode(seg)) as { exp?: number };
    if (typeof payload.exp !== 'number') return true;
    return nowMs / 1000 >= payload.exp;
  } catch {
    return true;
  }
}
