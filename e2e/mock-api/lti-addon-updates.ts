// Another file of an add-on that is there. The mock compares what its journey changes.
import {
  addedTo,
  addonAbout,
  addonAsks,
  addonTool,
  isWithinAsks,
  UpdateAddonBody,
  type AddonAccess,
  type AddonFile,
  type AddonUpdate,
  type LtiTool,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';

/** What the mock keeps of a file, next to the tool. */
interface Kept {
  icon?: string;
  asked: AddonAccess;
  /** What it is told about everyone. */
  events: AddonAccess['events'];
  times: number;
}
/** By the id of its tool. The real API draws an icon anew first. */
const kept = new Map<string, Kept>();

export const iconOf = (toolId: string): string | undefined => kept.get(toolId)?.icon;

export function keepFile(toolId: string, file: AddonFile, { events }: AddonAccess): void {
  const times = (kept.get(toolId)?.times ?? 0) + 1;
  kept.set(toolId, { icon: file.open_lms_addon.icon, asked: addonAsks(file), events, times });
}

/** What the file changes, or undefined when it says nothing new. */
export function updateOf(tool: LtiTool, file: AddonFile): AddonUpdate | undefined {
  const before = kept.get(tool.id);
  if (!before) {
    return undefined;
  }
  const { asked, events, times } = before;
  const asks = addonAsks(file);
  const next = addonTool(file);
  const isMoved = next.targetLinkUri !== tool.targetLinkUri;
  return isMoved || JSON.stringify(asks) !== JSON.stringify(asked)
    ? {
        name: tool.name,
        has: { fields: tool.allowedFields, roster: tool.roster ?? 'off', events },
        wants: addedTo(asked, asks),
        changes: isMoved ? ['addresses'] : [],
        seen: String(times),
      }
    : undefined;
}

export function update(
  tool: LtiTool | undefined,
  file: AddonFile,
  body: unknown,
  secret: string,
): Answer {
  const given = UpdateAddonBody.safeParse(body);
  const before = tool && kept.get(tool.id);
  if (!given.success || !tool || given.data.seen !== String(before?.times)) {
    return failure('conflict', [{ path: 'seen', message: 'Changed meanwhile' }]);
  }
  const { allow } = given.data;
  if (!isWithinAsks(allow, addonAsks(file))) {
    return failure('validation_failed', [{ path: 'allow', message: 'Refused' }]);
  }
  const isFirst = before?.events.length === 0 && allow.events.length > 0;
  const { maker, domain } = addonAbout(file);
  const values = { ...addonTool(file), name: tool.name, addon: { ...tool.addon, maker, domain } };
  Object.assign(tool, values, { allowedFields: allow.fields, roster: allow.roster });
  keepFile(tool.id, file, allow);
  return { status: 200, body: { tool, ...(isFirst && { secret }) } };
}
