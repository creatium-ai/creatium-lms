// The add-on routes of the mock API: outside tools that come as one file. It allows two hosts.
import {
  addonAbout,
  addonAsks,
  addonCustom,
  AddonPausedBody,
  AddonFile,
  addonTool,
  InstallAddonBody,
  isWithinAsks,
  type AddonRead,
  type LessonAddons,
  type LtiTool,
  type LtiToolInput,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { iconOf, keepFile, update, updateOf } from './lti-addon-updates.ts';

const LISTED = ['quiz.example.org', 'lab.example.org'];
const SECRET = 'whsec_bWFkZSB1cCBmb3IgdGhlIGJyb3dzZXIgdGVzdHM=';
const PATH = /^\/admin\/lti\/addons(?:\/read|\/([^/]+)\/paused)?$/;
export const isAddonsPath = (pathname: string): boolean => PATH.test(pathname);

/** The kinds of lesson that add-ons bring, for a course author. */
export const lessonAddonsOf = (tools: readonly LtiTool[]): LessonAddons => ({
  items: tools.flatMap(({ id, name, addon }) =>
    addon
      ? {
          ...{ toolId: id, name, maker: addon.maker, icon: iconOf(id) },
          ...(addon.stopped && { isStopped: true as const }),
        }
      : [],
  ),
});

function fileOf(text: string): AddonFile | undefined {
  try {
    return AddonFile.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

function read(file: AddonFile | undefined, tools: readonly LtiTool[]): AddonRead {
  if (!file) {
    return { kind: 'wrong', parts: ['initiate_login_uri'] };
  }
  const about = addonAbout(file);
  if (!LISTED.includes(about.domain)) {
    return { kind: 'not_listed', hosts: [about.domain] };
  }
  const there = ofDomain(tools, file);
  const changed = there && updateOf(there, file);
  return there && !changed
    ? { kind: 'there', name: there.name }
    : {
        ...{ kind: 'addon', name: addonTool(file).name, ...about, update: changed },
        ...{ icon: file.open_lms_addon.icon, asks: addonAsks(file), ...addonCustom(file) },
      };
}

const ofDomain = (tools: readonly LtiTool[], file: AddonFile): LtiTool | undefined =>
  tools.find(({ addon }) => addon?.domain === addonAbout(file).domain);

/** Whoever runs the server takes one host off its list. */
export function delist(tools: readonly LtiTool[], domain: string): void {
  for (const { addon } of tools) {
    if (addon?.domain === domain) {
      addon.stopped = 'not_listed';
    }
  }
}

/** An admin stops an add-on, or turns it back on. */
function pause(id: string, body: unknown, tools: readonly LtiTool[]): Answer {
  const given = AddonPausedBody.safeParse(body);
  const addon = tools.find((tool) => tool.id === id)?.addon;
  if (!given.success || !addon) {
    return failure(addon ? 'validation_failed' : 'not_found');
  }
  addon.stopped = given.data.paused ? 'paused' : undefined;
  return { status: 204, body: undefined };
}

/** `make` registers the tool as one that was typed in by hand. */
export function onAddons(
  pathname: string,
  body: { file?: string; allow?: unknown },
  tools: LtiTool[],
  make: (input: LtiToolInput) => LtiTool,
): Answer {
  const id = PATH.exec(pathname)?.[1];
  const file = 'seen' in body && fileOf(body.file ?? '');
  if (file) {
    return update(ofDomain(tools, file), file, body, SECRET);
  }
  return id ? pause(id, body, tools) : onFile(pathname, body, tools, make);
}

function onFile(
  pathname: string,
  body: { file?: string; allow?: unknown },
  tools: LtiTool[],
  make: (input: LtiToolInput) => LtiTool,
): Answer {
  const file = fileOf(body.file ?? '');
  const found = read(file, tools);
  if (pathname.endsWith('/read')) {
    return { status: 200, body: found };
  }
  const given = InstallAddonBody.safeParse(body);
  const isFine = given.success && file && isWithinAsks(given.data.allow, addonAsks(file));
  if (!isFine || found.kind !== 'addon') {
    return found.kind === 'there'
      ? failure('conflict', [{ path: 'there', message: 'Installed already' }])
      : failure('validation_failed', [{ path: 'allow', message: 'Refused' }]);
  }
  const { fields: allowedFields, roster, events } = given.data.allow;
  const tool = make({ ...addonTool(file), allowedFields, roster });
  const { maker, domain } = addonAbout(file);
  tools.push({ ...tool, addon: { maker, domain } });
  keepFile(tool.id, file, given.data.allow);
  return { status: 201, body: { tool, ...(events.length > 0 && { secret: SECRET }) } };
}
