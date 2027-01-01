// Saved progress reports: the same paths, access and conflicts as the real routes, for the reports
// of everyone who signs in within one test. There is none at first, and the people never change.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  NewSavedReportBody,
  REPORT_FIELD_LABELS,
  ReportEmailBody,
  SavedReportChangesBody,
  type ReportField,
  type SavedReport,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

type Kept = Omit<SavedReport, 'mine' | 'canDelete' | 'ownerName'> & { key: string; owner: string };
interface Caller {
  token: string;
  actorId: string;
}

const REPORTS = '/saved-reports';
const MINE = '/me/saved-reports';
const READS = 'progress.read';
const MANAGES = 'platform.manage';
const ENROLMENT = '7a1d6c1e-0000-4000-8000-00000000000';
const DONE = '2026-12-01';
const lists = new Map<string, Kept[]>();
const ok = (body: unknown, status = 200): Answer => ({ status, body });
const at = (path: string) => [{ path, message: 'mock' }];
const invalid = (): Answer => failure('validation_failed', at('body'));

/** Two people who are late, as the file says them. */
const PEOPLE: readonly Partial<Record<ReportField, string>>[] = [
  { name: 'Asha Example', team: 'Sales', course: 'Fire safety' },
  { name: 'Bo Example', team: 'Support', course: 'Data privacy' },
].map((person) => ({ ...person, status: 'Not started', dueAt: DONE, overdue: 'Yes' }));

const rowsOf = ({ fields }: Kept) =>
  PEOPLE.map((person, index) => ({
    enrolmentId: `${ENROLMENT}${index}`,
    cells: fields.map((field) => person[field] ?? null),
  }));

function fileOf(report: Kept): string {
  const lines = [
    report.fields.map((field) => REPORT_FIELD_LABELS[field]),
    ...rowsOf(report).map(({ cells }) => cells.map((cell) => cell ?? '')),
  ];
  const text = lines.map((line) => line.map((cell) => `"${cell}"`).join(',')).join('\r\n');
  return `\ufeff${text}\r\n`;
}

function listOf(token: string): Kept[] {
  const key = keyOf(token);
  const list = lists.get(key) ?? [];
  lists.set(key, list);
  return list;
}

const shown = ({ key: _key, owner, ...report }: Kept, { token, actorId }: Caller): SavedReport => {
  const mine = owner === actorId;
  const manages = permissionsNow(token).includes(MANAGES);
  return {
    ...report,
    mine,
    ownerName: mine ? null : 'Someone Example',
    canDelete: mine || manages,
  };
};

/** Each Monday or month, or never, for whoever asks. */
function email(report: Kept, caller: Caller, body: unknown): Answer {
  const input = ReportEmailBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  report.emailEvery = input.data.every;
  return ok(shown(report, caller));
}

const NAMELESS = { unitName: null, groupName: null, courseTitle: null };

function create(list: Kept[], caller: Caller, body: unknown): Answer {
  const input = NewSavedReportBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  const { key } = input.data;
  const made = list.find((report) => report.key === key);
  const more = {
    id: randomUUID(),
    owner: caller.actorId,
    revision: 0,
    emailEvery: null,
    ...NAMELESS,
  };
  const report = made ?? { ...input.data, ...more, updatedAt: new Date().toISOString() };
  if (!made) {
    list.push(report);
  }
  return ok(shown(report, caller), 201);
}

function change(report: Kept, caller: Caller, body: unknown): Answer {
  const input = SavedReportChangesBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  const { revision, ...given } = input.data;
  if (report.owner !== caller.actorId) {
    return failure('forbidden');
  }
  if (revision !== report.revision) {
    return failure('conflict', at('body.revision'));
  }
  Object.assign(report, given, { revision: revision + 1, updatedAt: new Date().toISOString() });
  return ok(shown(report, caller));
}

const mayOpen = (report: Kept, { actorId }: Caller): boolean =>
  report.shared || report.owner === actorId;

function read(report: Kept, caller: Caller, part: string | undefined): Answer {
  if (part === 'rows') {
    return ok({ fields: report.fields, items: rowsOf(report), nextCursor: null });
  }
  return ok(part === 'export' ? fileOf(report) : shown(report, caller));
}

async function answerOne(
  req: IncomingMessage,
  { list, caller }: { list: Kept[]; caller: Caller },
  [id, part]: string[],
): Promise<Answer> {
  const report = list.find((one) => one.id === id && mayOpen(one, caller));
  if (!report) {
    return failure('not_found');
  }
  if (req.method === 'PUT') {
    const body = await readJson(req);
    return part === 'email' ? email(report, caller, body) : change(report, caller, body);
  }
  if (req.method === 'DELETE') {
    list.splice(list.indexOf(report), 1);
    return { status: 204, body: null };
  }
  return read(report, caller, part);
}

export const isSavedReportsPath = (path: string): boolean =>
  [REPORTS, MINE].some((start) => path === start || path.startsWith(`${start}/`));

async function answerFor(req: IncomingMessage, caller: Caller, url: URL): Promise<Answer> {
  if (!permissionsNow(caller.token).includes(READS)) {
    return failure('forbidden');
  }
  const list = listOf(caller.token);
  const parts = url.pathname.split('/saved-reports')[1]?.split('/').filter(Boolean) ?? [];
  if (parts.length > 0) {
    return answerOne(req, { list, caller }, parts);
  }
  if (req.method === 'POST') {
    return create(list, caller, await readJson(req));
  }
  const items = list.filter((report) => mayOpen(report, caller));
  return ok({ items: items.map((report) => shown(report, caller)), canCreate: true });
}

export async function answerSavedReports(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const who = whoCalls(req);
  send(res, 'token' in who ? await answerFor(req, who, url) : personaFailure(who));
}
