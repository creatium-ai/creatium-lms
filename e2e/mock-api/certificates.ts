// Certificates of courses, as the real API answers them: one course of the learner gave one.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ChangeCertificateSettings, type CourseCertificateSettings } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { MODULE_COURSES } from './module-courses.ts';
import type { Session } from './sessions.ts';
import { aPdf } from './pdf.ts';

export const CERTIFICATE_ID = '5c5c5c5c-0000-4000-8000-000000000001';

const OFF: CourseCertificateSettings = { enabled: false };
const saved = new Map<string, CourseCertificateSettings>();
const keyOf = (token: string, courseId: string): string => `${token} ${courseId}`;

export const readPolicy = (token: string, courseId: string): Answer => ({
  status: 200,
  body: saved.get(keyOf(token, courseId)) ?? OFF,
});

export function savePolicy(token: string, courseId: string, body: unknown): Answer {
  const input = ChangeCertificateSettings.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  saved.set(keyOf(token, courseId), input.data.settings);
  return { status: 200, body: input.data.settings };
}

const FILE = /^\/me\/certificates\/5c5c5c5c-0000-4000-8000-00000000000[1-3]\/download$/;

/** The file of a certificate. */
export function answerCertificateFile(req: IncomingMessage, res: ServerResponse, url: URL) {
  if (req.method !== 'GET' || !FILE.test(url.pathname)) {
    return false;
  }
  res.writeHead(200, { 'content-type': 'application/pdf' });
  res.end(aPdf('Certificate of completion', ['Amelia Rose', 'Data privacy basics']));
  return true;
}

const award = (recipient: string | null) => ({
  certificateId: CERTIFICATE_ID,
  company: 'Northwind',
  course: 'Data privacy basics',
  recipient: recipient ?? 'Amelia Rose',
  completedOn: '2026-12-08',
  expiresOn: null,
  status: 'valid',
});

/** The only course that always gave one, or one that a test gave an end. Null for any other. */
export function awardFrom({ displayName, enrolments }: Session, courseId: string) {
  const held = enrolments.find(({ course }) => course.id === courseId);
  if (held?.certificate) {
    const ended = held.unassigned ? { canRenew: false } : {};
    return { ...award(displayName), course: held.course.title, ...held.certificate, ...ended };
  }
  return courseId === MODULE_COURSES.grown ? award(displayName) : null;
}
