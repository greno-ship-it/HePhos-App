// Self-service (P1.4c) — incident/near-miss reporting + PTO (reuses the existing
// /team/leave/* stack). All over authedFetch; a thrown fetch = offline. Writes need
// connectivity and fail honestly.

import { authedFetch } from './api';

// ── Incidents ─────────────────────────────────────────────────────────────────────

export interface Incident {
  id: string;
  kind: 'incident' | 'near_miss' | string;
  severity: 'low' | 'medium' | 'high' | 'critical' | string;
  description: string;
  location: string | null;
  status: string;
  project_id: string | null;
  reported_by_name: string | null;
  occurred_at: string | null;
  created_at: string | null;
}

export async function reportIncident(input: {
  description: string;
  kind: 'incident' | 'near_miss';
  severity: 'low' | 'medium' | 'high' | 'critical';
  project_id?: string | null;
  location?: string;
}): Promise<{ incident: Incident }> {
  const r = await authedFetch('/incidents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!r.ok) {
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(String(d.detail ?? `Could not report (${r.status})`));
  }
  return (await r.json()) as { incident: Incident };
}

export async function fetchIncidents(): Promise<{ incidents: Incident[]; is_owner: boolean }> {
  const r = await authedFetch('/incidents');
  if (!r.ok) throw new Error(`incidents returned ${r.status}`);
  return (await r.json()) as { incidents: Incident[]; is_owner: boolean };
}

// ── PTO / leave (reuses /team/leave/*) ──────────────────────────────────────────────

export interface LeaveType {
  id: string;
  name: string;
  code: string | null;
  is_paid: boolean;
}

export interface LeaveRequest {
  id: string;
  status: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  leave_type_name?: string | null;
  type_name?: string | null;
}

export async function fetchLeaveTypes(): Promise<LeaveType[]> {
  const r = await authedFetch('/team/leave/types');
  if (!r.ok) throw new Error(`leave types returned ${r.status}`);
  const j = (await r.json()) as { data?: LeaveType[] };
  return j.data ?? [];
}

export async function fetchMyLeave(employeeId: string): Promise<LeaveRequest[]> {
  const r = await authedFetch(`/team/leave/requests?employee_id=${encodeURIComponent(employeeId)}`);
  if (!r.ok) throw new Error(`leave requests returned ${r.status}`);
  const j = (await r.json()) as { data?: LeaveRequest[] };
  return j.data ?? [];
}

export async function createLeaveRequest(input: {
  employee_id: string;
  leave_type_id: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;   // YYYY-MM-DD
  reason?: string;
}): Promise<LeaveRequest> {
  const r = await authedFetch('/team/leave/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!r.ok) {
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(String(d.detail ?? `Could not submit request (${r.status})`));
  }
  return (await r.json()) as LeaveRequest;
}
