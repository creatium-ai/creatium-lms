import 'server-only';
import {
  InstallAddonBody,
  ReadAddonBody,
  UpdateAddonBody,
  type AddonRead,
  type InstalledAddon,
} from '@open-lms/contracts';
import { installAddon, readAddon, updateAddon } from '../../../../../_api/lti-addons';
import type { ApiFailure, ApiResult } from '../../../../../_api/admin-call';
import { changed, reasonOf, type Refused } from '../_actions/outcome';
import { toOutsideTool, type OutsideTool } from '../_state/tool';
import { NOT_ADDED } from './copy';

export type ReadResult = AddonRead | Refused;
export type InstallResult =
  | { kind: 'installed'; tool: OutsideTool; secret: string | null }
  /** Nothing was added or changed, and why. */
  | { kind: 'not_added'; message: string }
  | Refused;

const WRONG: AddonRead = { kind: 'wrong', parts: [] };

/** A file that is too large or empty does not get as far as the API. */
export async function readFile(input: unknown): Promise<ReadResult> {
  const body = ReadAddonBody.safeParse(input);
  if (!body.success) {
    return WRONG;
  }
  const answer = await readAddon(body.data);
  return answer.ok ? answer.data : reasonOf(answer);
}

/** What the API names when it refuses: it has read the file again, so anything can have changed. */
function whyNot(failure: ApiFailure): InstallResult {
  const isSaid = failure.kind === 'conflict' || failure.kind === 'invalid';
  if (!isSaid) {
    return reasonOf(failure);
  }
  const [message] = (failure.paths ?? []).flatMap((path) =>
    Object.hasOwn(NOT_ADDED, path) ? (NOT_ADDED[path] ?? []) : [],
  );
  return { kind: 'not_added', message: message ?? NOT_ADDED.other };
}

function resultOf(answer: ApiResult<InstalledAddon>, event: string): InstallResult {
  if (!answer.ok) {
    return whyNot(answer);
  }
  const { tool, secret = null } = answer.data;
  changed(event, tool.id);
  return { kind: 'installed', tool: toOutsideTool(tool), secret };
}

export async function installFromFile(input: unknown): Promise<InstallResult> {
  const body = InstallAddonBody.safeParse(input);
  if (!body.success) {
    return { kind: 'not_added', message: NOT_ADDED.other };
  }
  return resultOf(await installAddon(body.data), 'add-on installed');
}

export async function updateFromFile(input: unknown): Promise<InstallResult> {
  const body = UpdateAddonBody.safeParse(input);
  if (!body.success) {
    return { kind: 'not_added', message: NOT_ADDED.seen };
  }
  return resultOf(await updateAddon(body.data), 'add-on updated');
}
