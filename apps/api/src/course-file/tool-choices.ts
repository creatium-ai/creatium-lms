import { ContentUrl } from '@open-lms/contracts';
import { findLtiTool, type ItemContentValues } from '@open-lms/db';
import { z } from 'zod';
import { unseal } from '../lti/sealing.js';
import { type ImportContext } from './import.js';
import { type CourseFile, lessonsOf, isTool } from './format.js';

const Saved = z.strictObject({
  choiceId: z.guid().optional(),
  toolId: z.guid(),
  url: ContentUrl,
  toolAddress: z.literal(true).optional(),
  custom: z.record(z.string(), z.string()),
});

// A file can be edited. Only a choice sealed for this company can carry launch parameters.
export async function restoreChoices({ db, actor, settings }: ImportContext, course: CourseFile) {
  const found = new Map<string, ItemContentValues>();
  if (!settings) {
    return found;
  }
  const { organisationId } = actor;
  for (const { content } of lessonsOf(course)) {
    if (!isTool(content) || !content.choice || found.has(content.choice)) {
      continue;
    }
    const selected = opened(content.choice, organisationId, settings);
    if (!selected) {
      continue;
    }
    const { url, toolId, params } = selected;
    if (await findLtiTool(db, organisationId, toolId)) {
      found.set(content.choice, {
        kind: 'lti',
        ltiToolId: toolId,
        contentUrl: url,
        ltiParams: params,
        completionRule: 'tool_reports',
      });
    }
  }
  return found;
}

function opened(
  choice: string,
  organisationId: string,
  settings: NonNullable<ImportContext['settings']>,
) {
  const params = unseal(choice, 'choice:' + organisationId, settings.keyEncryptionKeys);
  if (!params) {
    return undefined;
  }
  const saved = Saved.safeParse(JSON.parse(params));
  if (!saved.success) {
    return undefined;
  }
  const { toolId, url } = saved.data;
  if (!settings.allowHttpTools && !url.startsWith('https:')) {
    return undefined;
  }
  return { toolId, url, params };
}
