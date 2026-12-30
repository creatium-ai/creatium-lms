import { type Request, type Response } from 'express';
import { type NewXapiDocument, type XapiDocument } from '@open-lms/db';
import { cmi5 } from '@open-lms/standards';
import { readBytes } from '../../http/body.js';
import { documentRecord, JSON_TYPE } from '../records.js';
import { type Asked } from './document-request.js';
import { isTooDeep, TOO_DEEP } from './nesting.js';
import { checkPreconditions } from './preconditions.js';
import { notValid } from './query.js';

/** What a write brings. A DELETE brings nothing. */
export async function sentDocument(
  req: Request,
  res: Response,
): Promise<NewXapiDocument | undefined> {
  if (req.method === 'DELETE') {
    return undefined;
  }
  const type = req.get('content-type') ?? 'application/octet-stream';
  return documentRecord(await readBytes(req, res), type);
}

const isJson = (contentType: string): boolean =>
  contentType.split(';')[0].trim().toLowerCase() === JSON_TYPE;

function objectIn({ content, contentType }: NewXapiDocument): Record<string, unknown> {
  let value: unknown;
  try {
    value = isJson(contentType) ? JSON.parse(Buffer.from(content).toString('utf8')) : undefined;
  } catch {
    value = undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw notValid('body', 'Only JSON objects can be put together');
  }
  if (isTooDeep(value)) {
    throw notValid('body', TOO_DEEP);
  }
  return value as Record<string, unknown>;
}

/** xAPI has POST put the fields sent over those of the document that is there. */
function merged(before: XapiDocument | undefined, sent: NewXapiDocument): NewXapiDocument {
  if (!before) {
    return sent;
  }
  const fields = { ...objectIn(before), ...objectIn(sent) };
  return documentRecord(Buffer.from(JSON.stringify(fields)), JSON_TYPE);
}

function checkPreferences({ resource, id }: Asked, document: NewXapiDocument): void {
  if (resource !== 'agentProfile' || id !== cmi5.LEARNER_PREFERENCES_PROFILE_ID) {
    return;
  }
  const checked = cmi5.checkCmi5LearnerPreferences(objectIn(document));
  if (!checked.ok) {
    throw notValid('body', checked.problems.join(' '));
  }
}

interface Write {
  before: XapiDocument | undefined;
  sent: NewXapiDocument | undefined;
}

/**
 * The document as a write leaves it, or undefined when it deletes it. Refuses what no content may
 * write. A learner's launch and the preview of a course both ask here.
 */
export function documentAfter(
  req: Request,
  asked: Asked,
  { before, sent }: Write,
): NewXapiDocument | undefined {
  checkPreconditions(req, before?.etag, asked.resource === 'agentProfile');
  if (!sent) {
    return undefined;
  }
  const document = req.method === 'POST' ? merged(before, sent) : sent;
  checkPreferences(asked, document);
  return document;
}
