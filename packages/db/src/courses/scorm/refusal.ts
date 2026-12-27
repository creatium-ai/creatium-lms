/** `no_session`: the address is wrong or ran out. The others say why its owner may not go on. */
export type ScormRefusal =
  'no_session' | 'superseded' | 'not_enrolled' | 'not_published' | 'deactivated' | 'access_ended';

export interface Standing {
  currentLaunchId: string;
  launchId: string;
  removedAt: Date | null;
  open: boolean;
  published: boolean;
  kind: string | null;
  personStatus: string;
}

// Checked again on every request: a launch does not outlive its owner's right to learn.
export function refusalOf(row: Standing): ScormRefusal | undefined {
  if (row.personStatus !== 'active') {
    return 'deactivated';
  }
  if (row.removedAt !== null) {
    return 'not_enrolled';
  }
  if (!row.published || row.kind !== 'scorm') {
    return 'not_published';
  }
  if (!row.open) {
    return 'access_ended';
  }
  return row.currentLaunchId === row.launchId ? undefined : 'superseded';
}
