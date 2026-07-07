// Field context (P1.2) — the live single-project envelope + write paths.
// Types mirror backend api/routers/field_context.py. Reads/writes go through
// authedFetch; a thrown error is the offline signal (MyJob falls back to the
// cached job packet). Writes require connectivity (doctrine: writes pause honestly).

import { authedFetch } from './api';
import type { ClientCard, JobScope, TeamMember } from './packet';

export interface WorkInstruction {
  source: string;
  assembly_task_id: string;
  title: string | null;
  description: string | null;
  estimated_hours: number | null;
  notes: string | null;
  wi_title?: string | null;
  wi_content?: string | null;
  safety_notes?: string | null;
  tools_required?: string | null;
}

export interface FCTask {
  id: string;
  title: string;
  description: string | null;
  status: 'open' | 'in_progress' | 'blocked' | 'done' | string;
  assigned_to: string | null;
  sort_order: number;
  assembly_task_id: string | null;
  evidence_required: boolean;
  has_evidence: boolean;
  work_instruction: WorkInstruction | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface FCBlocker {
  id: string;
  description: string;
  status: 'open' | 'resolved' | string;
  raised_by: string | null;
  created_at: string | null;
  resolved_at: string | null;
}

export interface FCQuestion {
  id: string;
  body: string;
  status: 'open' | 'answered' | string;
  asked_by: string | null;
  answer: string | null;
  created_at: string | null;
  answered_at: string | null;
}

export interface SiteProtocol {
  known_conditions: string | null;
  jurisdiction: string | null;
  utility_providers: string | null;
}

export interface FieldContext {
  project_id: string;
  name: string | null;
  project_number: string | null;
  status: string | null;
  property_id: string | null;
  scope: JobScope;
  client_card: ClientCard | null;
  team: TeamMember[];
  site_protocol: SiteProtocol | null;
  tasks: FCTask[];
  blockers: FCBlocker[];
  questions: FCQuestion[];
  can_change_task_status: boolean;
  standing: string;
}

export async function fetchFieldContext(projectId: string): Promise<FieldContext> {
  const r = await authedFetch(`/projects/${projectId}/field-context`);
  if (!r.ok) throw new Error(`field-context returned ${r.status}`);
  return (await r.json()) as FieldContext;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const r = await authedFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const detail = await r.json().catch(() => ({})) as Record<string, unknown>;
    throw new Error(String(detail.detail ?? `Request failed (${r.status})`));
  }
  return (await r.json()) as T;
}

export async function patchTaskStatus(taskId: string, status: string): Promise<FCTask> {
  const r = await authedFetch(`/project-tasks/${taskId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  if (!r.ok) {
    const detail = await r.json().catch(() => ({})) as Record<string, unknown>;
    throw new Error(String(detail.detail ?? `Could not update status (${r.status})`));
  }
  return (await r.json()) as FCTask;
}

export function createBlocker(projectId: string, description: string): Promise<FCBlocker> {
  return postJson<FCBlocker>(`/projects/${projectId}/project-blockers`, { description });
}

export function createQuestion(projectId: string, body: string): Promise<FCQuestion> {
  return postJson<FCQuestion>(`/projects/${projectId}/project-questions`, { body });
}
