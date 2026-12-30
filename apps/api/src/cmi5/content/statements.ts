import { type Request, type RequestHandler, type Response } from 'express';
import { type Database, findXapiStatements } from '@open-lms/db';
import { xapi } from '@open-lms/standards';
import { ApiError } from '../../errors.js';
import { readBody } from '../../http/body.js';
import { type Log } from '../../http/request-context.js';
import { type ContentSettings } from '../../scorm/content/settings.js';
import { sentOf } from './caller.js';
import { neededParameter, notValid, parameter } from './query.js';
import { changesOf, readStatements, StatementsRefused } from './statement-store.js';
import { CONSISTENT } from './xapi-headers.js';

const STATEMENT_ID = 'statementId';
/** What xAPI allows beside the id of one statement (1.0.3, part three, 2.1.3). */
const WITH_ID = new Set([STATEMENT_ID, 'attachments', 'format']);

interface StoreOptions {
  log: Log;
  settings: ContentSettings;
}

/** Stores statements, all or none. A refusal is logged by rule: it is how a course gets stuck. */
async function store(
  res: Response,
  { log, settings }: StoreOptions,
  statements: xapi.Statement[],
): Promise<void> {
  const { caller, change } = sentOf(res);
  try {
    await change(async (current, tx) => ({
      answer: undefined,
      changes: await changesOf(tx, current, statements, settings.maxStateBytes),
    }));
  } catch (err) {
    if (err instanceof StatementsRefused) {
      const { attemptId } = caller.session;
      const rules = [...new Set(err.problems.map(({ code }) => code))];
      log({ level: 'warn', msg: 'cmi5 statements refused', attemptId, rules });
    }
    throw err;
  }
}

function statementId(value: string): string {
  if (!xapi.isUuid(value)) {
    throw notValid(STATEMENT_ID, 'It must be a UUID');
  }
  return value.toLowerCase();
}

/** What is done with statements that are right by themselves. */
type Take = (res: Response, statements: xapi.Statement[]) => Promise<void>;

/** Statements from the content, one or many. Answers with their ids. */
export const takePosted =
  (take: Take): RequestHandler =>
  async (req, res) => {
    const statements = readStatements(await readBody(req, res, 'content'));
    await take(res, statements);
    res.json(statements.map(({ id }) => id));
  };

/** One statement from the content, with its id in the address. */
export const takePut =
  (take: Take): RequestHandler =>
  async (req, res) => {
    const id = statementId(neededParameter(req, STATEMENT_ID));
    const body = await readBody(req, res, 'content');
    if (Array.isArray(body)) {
      throw notValid('body', 'It must be one statement');
    }
    const [statement] = readStatements({ id, ...(body as object) });
    if (statement.id?.toLowerCase() !== id) {
      throw notValid(STATEMENT_ID, 'It is not the id of the statement');
    }
    await take(res, [statement]);
    res.status(204).end();
  };

export const postStatements = (options: StoreOptions): RequestHandler =>
  takePosted((res, statements) => store(res, options, statements));

export const putStatement = (options: StoreOptions): RequestHandler =>
  takePut((res, statements) => store(res, options, statements));

/** xAPI has any other parameter refused: a filter that does nothing would look obeyed. */
function refuseFilters({ query }: Request): void {
  const others = Object.keys(query).filter((name) => !WITH_ID.has(name));
  if (others.length > 0) {
    throw notValid(others[0], `It cannot be used together with ${STATEMENT_ID}`);
  }
}

/** The id of the one statement that is asked for. */
export function askedStatement(req: Request): string {
  if (parameter(req, STATEMENT_ID) === undefined) {
    throw notValid(STATEMENT_ID, 'Statements can be read one at a time, by id');
  }
  refuseFilters(req);
  return statementId(neededParameter(req, STATEMENT_ID));
}

export const noSuchStatement = () => new ApiError('not_found', 'There is no such statement');

/** One statement of the launch's own registration, by its id. */
export const getStatement =
  (db: Database): RequestHandler =>
  async (req, res) => {
    const { session, now } = sentOf(res).caller;
    const id = askedStatement(req);
    const [found] = await findXapiStatements(db, session.organisationId, [id]);
    if (found?.registrationId !== session.registrationId) {
      throw noSuchStatement();
    }
    // The statement store writes validated xAPI statements, with LMS-assigned metadata.
    const statement = found.statement as xapi.Statement;
    const body = req.query.format === 'ids' ? xapi.statementIdentifiers(statement) : statement;
    res.set(CONSISTENT, new Date(now).toISOString()).json(body);
  };
