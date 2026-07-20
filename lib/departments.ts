// Department tabs for the PRO surface — the main sections carried over from the
// HePhos desktop nav.
//
// This build targets a FULLY ACCESS-GRANTED user: every department is listed and
// reachable. Per-user visibility is assigned from the admin page on desktop, so
// when that lands the gating belongs here — filter this list against the
// permissions the server returns, rather than hiding rows in the panel.
//
// Naming note: the desktop nav uses the singular "Team" and "Map"; these use the
// plural per the mobile spec. Worth reconciling on one side eventually so the two
// platforms read identically.

export interface Department {
  id: string;
  label: string;
}

/** null id = the PRO home (the punch/assignments/feed bands). */
export const HOME_DEPARTMENT: Department = { id: 'home', label: 'Home' };

export const DEPARTMENTS: Department[] = [
  { id: 'operations', label: 'Operations' },
  { id: 'teams',      label: 'Teams' },
  { id: 'maps',       label: 'Maps' },
  { id: 'finance',    label: 'Finance' },
  { id: 'social',     label: 'Social' },
  { id: 'marketing',  label: 'Marketing' },
  { id: 'sentinel',   label: 'Sentinel' },
  { id: 'settings',   label: 'Settings' },
];

export function departmentLabel(id: string): string {
  if (id === HOME_DEPARTMENT.id) return HOME_DEPARTMENT.label;
  return DEPARTMENTS.find((d) => d.id === id)?.label ?? id;
}
