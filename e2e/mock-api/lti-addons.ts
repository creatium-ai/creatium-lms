// The add-on routes of the mock API: outside tools that come as one file. It allows one host.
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

const LISTED = 'quiz.example.org';
const SECRET = 'whsec_bWFkZSB1cCBmb3IgdGhlIGJyb3dzZXIgdGVzdHM=';
const PATH = /^\/admin\/lti\/addons(?:\/read|\/([^/]+)\/paused)?$/;
export const isAddonsPath = (pathname: string): boolean => PATH.test(pathname);

/** By the id of its tool. The real API draws an icon anew first. */
const icons = new Map<string, string | undefined>();

/** The kinds of lesson that add-ons bring, for a course author. */
export const lessonAddonsOf = (tools: readonly LtiTool[]): LessonAddons => ({
  items: tools.flatMap(({ id, name, addon }) =>
    addon
      ? {
          ...{ toolId: id, name, maker: addon.maker, icon: icons.get(id) },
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
  if (about.domain !== LISTED) {
    return { kind: 'not_listed', hosts: [about.domain] };
  }
  const there = tools.find(({ addon }) => addon?.domain === about.domain);
  return there
    ? { kind: 'there', name: there.name }
    : {
        ...{ kind: 'addon', name: addonTool(file).name, ...about },
        ...{ icon: file.open_lms_addon.icon, asks: addonAsks(file), ...addonCustom(file) },
      };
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
  icons.set(tool.id, file.open_lms_addon.icon);
  return { status: 201, body: { tool, ...(events.length > 0 && { secret: SECRET }) } };
}
