import type { AuditParty } from '@open-lms/contracts';

/** Who an enrolment rule or the assignment of a learning path is for. */
const COVERS: Readonly<Record<string, string>> = {
  person: 'a person',
  group: 'a group',
  unit: 'a team or division',
  organisation: 'everyone',
  course: 'whoever finishes another course',
};

export function coversText([kind = '']: string[], subject: AuditParty): string {
  const what = subject.type === 'learning_path' ? 'Assigned to' : 'Enrolls';
  return `${what}: ${COVERS[kind] ?? kind}`;
}
