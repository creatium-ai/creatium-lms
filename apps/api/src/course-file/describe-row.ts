import { type CourseContents } from '@open-lms/db';
import { seal } from '../lti/sealing.js';
import { toCollection, withShownFields } from '../routes/collection-values.js';
import { toLinkShown } from '../routes/link-shown.js';
import { type ContentInFile, type ItemContentInFile } from './format.js';

export type InFile = ContentInFile | ItemContentInFile;
export type Row = CourseContents['course'] | CourseContents['items'][number];

/** What is at an address: the columns that say how it is opened and when it is done. */
export function addressed(row: Row, url: string): InFile | null {
  switch (row.kind) {
    case 'link': {
      const completionRule = row.completionRule === 'on_open' ? 'on_open' : 'on_confirm';
      const shown = 'openIn' in row ? toLinkShown(row) : {};
      return { kind: 'link', url, completionRule, ...shown };
    }
    case 'video': {
      const { durationSeconds, completionPercent } = row;
      return {
        kind: 'video',
        url,
        durationSeconds,
        completionPercent: completionPercent as number,
      };
    }
    case 'coach':
    case 'roleplay':
      return { kind: row.kind, url, targetId: row.launchTargetId as string };
    default:
      return null;
  }
}

/** The form of a collection. What people added to it stays here. */
export function formOf(row: Row): InFile | null {
  const form = 'collection' in row ? toCollection(row.collection) : null;
  return form && withShownFields(form);
}

/** What was chosen in an outside tool, closed so that only an LMS with the same key reads it. */
export function sealedChoice(row: Row, key?: Buffer) {
  if (!key || !row.ltiParams) {
    return undefined;
  }
  // During upgrades an older server can change just the tool or address.
  const saved = JSON.parse(row.ltiParams) as { toolId: string; url: string };
  if (saved.toolId !== row.ltiToolId || saved.url !== row.contentUrl) {
    return undefined;
  }
  return seal(row.ltiParams, 'choice:' + row.organisationId, key);
}
