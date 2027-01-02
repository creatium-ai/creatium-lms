// Importing people from a CSV file, as the real API does it (apps/api/src/people/import): the same
// outcomes and reasons. It reads one file at a time and only what a test's file needs.
import type {
  ImportCheckResponse,
  ImportFileProblem,
  ImportReason,
  ImportResponse,
  ImportRow,
  Person,
  Role,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { treeNow } from './org-tree.ts';
import type { Tree } from './org-tree-data.ts';
import { codesForImport } from './people-import-code.ts';
import { changePerson, holdsRole, judgeHere, keyOf, placeIn } from './people-import-here.ts';
import { bad, readEmail } from './people-input.ts';
import { BY_HAND, createPerson, LIMITS } from './people-rules.ts';
import type { Call, Route } from './people.ts';

const ROWS_SHOWN = 500;
const COLUMNS = ['email', 'name', 'team', 'role', 'direct manager', 'start date'] as const;
type Column = (typeof COLUMNS)[number];
type Cells = Record<Column, string>;

const ROLE_NAMES: Readonly<Record<string, Role>> = {
  'it admin': 'it_admin',
  it_admin: 'it_admin',
  admin: 'admin',
  creator: 'author',
  author: 'author',
  manager: 'manager',
  auditor: 'auditor',
};
const NO_ROLE = ['', 'learner'];

/** The cells of one line. Quotes may hold the separator; a line break in them is not read. */
export function cellsOf(line: string, separator: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  let before = '';
  for (const sign of line) {
    if (sign === '"') {
      quoted = !quoted;
      // A doubled quote inside quotes stands for one.
      cell += quoted && before === '"' ? sign : '';
    } else if (sign === separator && !quoted) {
      cells.push(cell);
      cell = '';
    } else {
      cell += sign;
    }
    before = sign;
  }
  return [...cells, cell].map((each) => each.trim());
}

interface FileLine {
  line: number;
  cells: Cells;
  extra: boolean;
}
type ReadFile = { lines: FileLine[]; ignored: string[] } | { problem: ImportFileProblem };

function readFile(text: string): ReadFile {
  const [first = '', ...rest] = text.replace(/^\uFEFF/, '').split(/\r\n|\n/);
  if (first.trim() === '') {
    return { problem: 'file.empty' };
  }
  const separator = [',', ';', '\t'].find((sign) =>
    cellsOf(first, sign).some((name) => name.toLowerCase() === 'email'),
  );
  if (separator === undefined) {
    return { problem: 'file.columns' };
  }
  const names = cellsOf(first, separator).map((name) => name.toLowerCase());
  const lines = rest.flatMap((whole, at): FileLine[] => {
    const found = cellsOf(whole, separator);
    const cell = (column: Column): string => found[names.indexOf(column)] ?? '';
    const cells = {
      email: cell('email'),
      name: cell('name'),
      team: cell('team'),
      role: cell('role'),
      'direct manager': cell('direct manager').toLowerCase(),
      'start date': cell('start date'),
    };
    const extra = found.slice(names.length).some((more) => more !== '');
    return whole.trim() === '' ? [] : [{ line: at + 2, cells, extra }];
  });
  const isKnown = (name: string): boolean => (COLUMNS as readonly string[]).includes(name);
  return lines.length === 0
    ? { problem: 'file.empty' }
    : { lines, ignored: names.filter((name) => !isKnown(name)) };
}

interface Known {
  people: readonly Person[];
  tree: Tree;
  seen: Set<string>;
  /** Everyone who can be a direct manager: who is here, and who is on a line. */
  managers: Set<string>;
  /** Whether people who are here already are updated too. */
  update: boolean;
}

function unitsNamed(name: string, tree: Tree) {
  const asked = name.toLowerCase();
  return [...tree.units.values()].filter((unit) => unit.name.toLowerCase() === asked);
}

function teamProblem(name: string, tree: Tree): ImportReason | undefined {
  const named = unitsNamed(name, tree);
  if (name === '' || named.length === 1) {
    return undefined;
  }
  return named.length === 0 ? 'unknown_team' : 'ambiguous_team';
}

function roleProblem(name: string, person?: Person): ImportReason | undefined {
  const asked = name.toLowerCase();
  if (NO_ROLE.includes(asked)) {
    return undefined;
  }
  const role = ROLE_NAMES[asked];
  if (role === undefined) {
    return 'unknown_role';
  }
  if (person && holdsRole(person, role)) {
    return undefined;
  }
  return role === 'it_admin' || role === 'auditor' ? 'role_not_allowed' : undefined;
}

/** Only for who is new: this mock changes no direct manager of who is here. Nor does it see loops. */
function managerProblem({ cells }: FileLine, managers: Set<string>): ImportReason | undefined {
  const manager = cells['direct manager'];
  if (manager !== '' && manager === readEmail(cells.email)) {
    return 'own_manager';
  }
  return manager === '' || managers.has(manager) ? undefined : 'unknown_manager';
}

function emailProblem({ cells, extra }: FileLine, seen: Set<string>): ImportReason | undefined {
  if (extra) {
    return 'extra_cells';
  }
  if (cells.email === '') {
    return 'no_email';
  }
  const email = readEmail(cells.email);
  if (email === undefined) {
    return 'invalid_email';
  }
  if (seen.has(email)) {
    return 'duplicate';
  }
  seen.add(email);
  return undefined;
}

function rowOf(read: FileLine, { people, tree, seen, managers, update }: Known): ImportRow {
  const { line, cells } = read;
  const row = {
    line,
    email: cells.email,
    displayName: cells.name,
    team: cells.team,
    role: cells.role,
  };
  const refused = (reason: ImportReason): ImportRow => ({ ...row, outcome: 'refused', reason });
  const who = emailProblem(read, seen);
  if (who) {
    return refused(who);
  }
  const here = people.find(({ email }) => email === readEmail(cells.email));
  if (here && !update) {
    return { ...row, outcome: 'existing' };
  }
  const name = cells.name.length > LIMITS.displayName ? 'invalid_name' : undefined;
  const reason = name ?? roleProblem(cells.role, here) ?? teamProblem(cells.team, tree);
  if (here) {
    const [unit] = unitsNamed(cells.team, tree);
    const asked = { name: cells.name, role: ROLE_NAMES[cells.role.toLowerCase()], unit };
    return { ...row, ...judgeHere(here, asked, reason, tree) };
  }
  const problem = reason ?? managerProblem(read, managers);
  return problem ? refused(problem) : { ...row, outcome: 'new' };
}

type Judged = { rows: ImportRow[]; ignored: string[]; lines: FileLine[] } | { answer: Answer };

const updates = ({ query }: Call): boolean => query.get('updateExisting') === 'true';

function judge(call: Call): Judged {
  const file = readFile(String(call.body));
  if ('problem' in file) {
    return { answer: failure('validation_failed', [bad(file.problem)]) };
  }
  const known = {
    people: call.state.people,
    tree: treeNow(call.token),
    seen: new Set<string>(),
    managers: new Set([
      ...call.state.people.flatMap(({ email, status }) =>
        status === 'deactivated' ? [] : [email],
      ),
      ...file.lines.flatMap(({ cells }) => readEmail(cells.email) ?? []),
    ]),
    update: updates(call),
  };
  const rows = file.lines.map((line) => rowOf(line, known));
  return { rows, ignored: file.ignored, lines: file.lines };
}

const of = (rows: readonly ImportRow[], outcome: ImportRow['outcome']): ImportRow[] =>
  rows.filter((row) => row.outcome === outcome);

function check(call: Call): Answer {
  const judged = judge(call);
  if ('answer' in judged) {
    return judged.answer;
  }
  const { rows, ignored } = judged;
  const refused = of(rows, 'refused');
  const always = [...refused, ...of(rows, 'changed')];
  const others = rows.filter((row) => !always.includes(row));
  const shown = others.slice(0, Math.max(0, ROWS_SHOWN - always.length));
  const body: ImportCheckResponse = {
    counts: {
      new: of(rows, 'new').length,
      changed: of(rows, 'changed').length,
      existing: of(rows, 'existing').length,
      refused: refused.length,
    },
    encoding: 'utf-8',
    ignoredColumns: ignored,
    rows: [...always, ...shown],
    rowsLeftOut: others.length - shown.length,
    ...(updates(call) ? { changesKey: keyOf(rows) } : {}),
  };
  return { status: 200, body };
}

const LOOK_AGAIN_MS = 50;

/** Gives those who were added their direct manager and start date, once all of them are here. */
function giveWork({ state }: Call, added: readonly Person[], lines: readonly FileLine[]): void {
  for (const { id, email } of added) {
    const cells = lines.find((line) => readEmail(line.cells.email) === email)?.cells;
    const manager = state.people.find((person) => person.email === cells?.['direct manager']);
    const startDate = cells?.['start date'] || null;
    state.work = { ...state.work, [id]: { directManagerId: manager?.id ?? null, startDate } };
  }
}

/** Adds them with the role the file gives. */
function addAll({ state, actorId, token }: Call, rows: readonly ImportRow[]): Person[] {
  const { people } = state;
  const now = new Date().toISOString();
  const scene = { people, actorId, permission: 'people.manage' as const, now };
  const before = people.length;
  const tree = treeNow(token);
  for (const { email, displayName, role, team } of rows) {
    createPerson(scene, { email: email.toLowerCase(), displayName: displayName || null });
    const given = ROLE_NAMES[role.toLowerCase()];
    const person = people.at(-1);
    person?.roles.push(...(given ? [{ role: given, sources: [BY_HAND] }] : []));
    const [unit] = unitsNamed(team, tree);
    if (person && unit) {
      placeIn(person, unit.id, tree);
    }
  }
  return people.slice(before);
}

/** Makes the changes of these rows, unless they are no longer those the check showed. */
function changeAll({ state, token, query }: Call, rows: readonly ImportRow[]): Answer | undefined {
  const seen = query.get('changes');
  if (rows.length > 0 && seen !== null && seen !== keyOf(rows)) {
    return failure('conflict', [bad('file.changed_since')]);
  }
  for (const row of rows) {
    const person = state.people.find(({ email }) => email === readEmail(row.email));
    if (person) {
      changePerson(person, row, treeNow(token));
    }
  }
  return undefined;
}

async function importAll(call: Call): Promise<Answer> {
  while (call.state.importHeld) {
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
  }
  const judged = judge(call);
  if ('answer' in judged) {
    return judged.answer;
  }
  const skipped = of(judged.rows, 'refused').length;
  if (skipped > 0 && call.query.get('skipRefused') !== 'true') {
    return failure('conflict');
  }
  const changed = of(judged.rows, 'changed');
  const refusal = changeAll(call, changed);
  if (refusal) {
    return refusal;
  }
  const added = addAll(call, of(judged.rows, 'new'));
  giveWork(call, added, judged.lines);
  const { importCodes } = call.state;
  const body: ImportResponse = {
    added: added.length,
    changed: changed.length,
    existing: of(judged.rows, 'existing').length,
    skipped,
    ...(importCodes ? { signInCode: codesForImport(added, importCodes) } : {}),
  };
  return { status: 200, body };
}

export const IMPORT_ROUTES: Route[] = [
  {
    method: 'POST',
    pattern: /^\/people\/import\/check$/,
    access: 'people.manage',
    file: true,
    run: check,
  },
  {
    method: 'POST',
    pattern: /^\/people\/import$/,
    access: 'people.manage',
    file: true,
    run: importAll,
  },
];
