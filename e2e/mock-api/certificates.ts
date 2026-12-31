// Certificates of courses, as the real API answers them: one course of the learner gave one.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ChangeCertificateSettings, type CourseCertificateSettings } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { MODULE_COURSES } from './module-courses.ts';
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

const FILE = `/me/certificates/${CERTIFICATE_ID}/download`;

/** The file of that certificate. */
export function answerCertificateFile(req: IncomingMessage, res: ServerResponse, url: URL) {
  if (req.method !== 'GET' || url.pathname !== FILE) {
    return false;
  }
  res.writeHead(200, { 'content-type': 'application/pdf' });
  res.end(aPdf('Certificate of completion', ['Amelia Rose', 'Data privacy basics']));
  return true;
}

/** The only course of the mock's learner that gave a certificate. */
export const isAwarded = (courseId: string): boolean => courseId === MODULE_COURSES.grown;

export const award = (recipient: string | null) => ({
  certificateId: CERTIFICATE_ID,
  company: 'Northwind',
  course: 'Data privacy basics',
  recipient: recipient ?? 'Amelia Rose',
  completedOn: '2026-12-08',
  expiresOn: null,
  status: 'valid',
});
