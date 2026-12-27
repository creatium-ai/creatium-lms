import type { ChangeCertificateSettings, CourseCertificateSettings } from '@open-lms/contracts';

export type SaveResult =
  { kind: 'saved'; settings: CourseCertificateSettings } | { kind: 'conflict' | 'failed' };
export type SavePolicy = (
  courseId: string,
  change: ChangeCertificateSettings,
) => Promise<SaveResult>;

export interface Draft {
  enabled: boolean;
  months: string;
  expires: boolean;
}

export function draftOf(settings: CourseCertificateSettings): Draft {
  const term = settings.enabled ? settings.validForMonths : null;
  return { enabled: settings.enabled, months: String(term ?? 12), expires: term !== null };
}

export function policyOf(draft: Draft): CourseCertificateSettings | null {
  if (!draft.enabled) {
    return { enabled: false };
  }
  if (!draft.expires) {
    return { enabled: true, validForMonths: null };
  }
  const term = Number(draft.months);
  return /^[0-9]+$/.test(draft.months) && term >= 1 && term <= 120
    ? { enabled: true, validForMonths: term }
    : null;
}

export function different(
  saved: CourseCertificateSettings,
  next: CourseCertificateSettings | null,
): boolean {
  return (
    next === null ||
    saved.enabled !== next.enabled ||
    (saved.enabled && next.enabled && saved.validForMonths !== next.validForMonths)
  );
}
