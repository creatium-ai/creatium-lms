import type { ChangeCertificateSettings, CourseCertificateSettings } from '@open-lms/contracts';

export type SaveResult =
  { kind: 'saved'; settings: CourseCertificateSettings } | { kind: 'conflict' | 'failed' };
export type SavePolicy = (
  courseId: string,
  change: ChangeCertificateSettings,
) => Promise<SaveResult>;

export interface Draft {
  enabled: boolean;
  term: number | null;
}

export const periods = [
  { value: 'never', label: 'No end date' },
  { value: '12', label: '1 year' },
  { value: '24', label: '2 years' },
  { value: '36', label: '3 years' },
];

/** Preserve a previously saved month term until the author actually replaces it. */
export function choicesFor(term: number | null) {
  if (term === null || periods.some((choice) => choice.value === String(term))) {
    return periods;
  }
  return [
    ...periods,
    { value: String(term), label: term === 1 ? '1 month' : `${term} months`, disabled: true },
  ];
}

export function draftOf(settings: CourseCertificateSettings): Draft {
  return { enabled: settings.enabled, term: settings.enabled ? settings.validForMonths : null };
}

export function policyOf(draft: Draft): CourseCertificateSettings {
  return draft.enabled ? { enabled: true, validForMonths: draft.term } : { enabled: false };
}

export function different(
  saved: CourseCertificateSettings,
  next: CourseCertificateSettings,
): boolean {
  return (
    saved.enabled !== next.enabled ||
    (saved.enabled && next.enabled && saved.validForMonths !== next.validForMonths)
  );
}
