import {
  LTI_FIELDS,
  LtiToolChange,
  LtiToolInput,
  type LtiField,
  type LtiRoster,
} from '@open-lms/contracts';
import { fieldsToSend } from '../../../../_form/fields-to-send';
import { fitsLines, linesOf as customLines, readCustom } from './custom';
import type { OutsideTool } from './tool';

export type KeyKind = LtiToolInput['key']['kind'];

/** The form as it is typed. */
export interface ToolValues {
  name: string;
  loginUrl: string;
  targetLinkUri: string;
  deepLinkUrl: string;
  /** One on each line; empty means the launch address. */
  redirectUris: string;
  keyKind: KeyKind;
  keyUrl: string;
  keyText: string;
  /** One name=value on each line. */
  custom: string;
  allowedFields: readonly LtiField[];
  roster: LtiRoster;
}

/** The fields something can be wrong with, in the order they are on the page. */
const PLAIN_FIELDS = [
  'name',
  'loginUrl',
  'targetLinkUri',
  'deepLinkUrl',
  'redirectUris',
  'keyUrl',
  'keyText',
] as const;
export const TOOL_FIELDS = [...PLAIN_FIELDS, 'custom'] as const;
/** The fields that say the same whatever is wrong with them. */
export type PlainField = (typeof PLAIN_FIELDS)[number];
export type ToolField = (typeof TOOL_FIELDS)[number];

const EMPTY: ToolValues = {
  name: '',
  loginUrl: '',
  targetLinkUri: '',
  deepLinkUrl: '',
  redirectUris: '',
  keyKind: 'jwks_url',
  keyUrl: '',
  keyText: '',
  custom: '',
  allowedFields: [],
  roster: 'off',
};

const customIsEditable = (tool: OutsideTool | null): boolean => !tool || fitsLines(tool.custom);
const shownCustom = (tool: OutsideTool | null): string =>
  tool && customIsEditable(tool) ? customLines(tool.custom) : '';

export function valuesOf(tool: OutsideTool | null): ToolValues {
  if (tool === null) {
    return EMPTY;
  }
  return {
    name: tool.name,
    loginUrl: tool.loginUrl,
    targetLinkUri: tool.targetLinkUri,
    deepLinkUrl: tool.deepLinkUrl ?? '',
    redirectUris: tool.redirectUris.join('\n'),
    keyKind: tool.keyUrl === null ? 'public_key' : 'jwks_url',
    keyUrl: tool.keyUrl ?? '',
    keyText: '',
    custom: shownCustom(tool),
    allowedFields: tool.allowedFields,
    roster: tool.roster,
  };
}

export const linesOf = (text: string): string[] => [
  ...new Set(
    text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  ),
];

/** The pasted key of this tool stays as it is: nothing new was pasted. */
export const keepsKey = (values: ToolValues, tool: OutsideTool | null): boolean =>
  tool !== null &&
  tool.keyUrl === null &&
  values.keyKind === 'public_key' &&
  values.keyText.trim() === '';

const keyOf = ({ keyKind, keyUrl, keyText }: ToolValues) =>
  keyKind === 'jwks_url'
    ? { kind: keyKind, url: keyUrl.trim() }
    : { kind: keyKind, key: keyText.trim() };

function bodyOf(values: ToolValues) {
  const launch = values.targetLinkUri.trim();
  const redirects = linesOf(values.redirectUris);
  const custom = readCustom(values.custom);
  return {
    name: values.name.trim(),
    loginUrl: values.loginUrl.trim(),
    targetLinkUri: launch,
    deepLinkUrl: values.deepLinkUrl.trim() || undefined,
    redirectUris: redirects.length > 0 ? redirects : [launch],
    // In one order, so that ticking a box twice is no change.
    allowedFields: LTI_FIELDS.filter((field) => values.allowedFields.includes(field)),
    roster: values.roster === 'off' ? undefined : values.roster,
    key: keyOf(values),
    ...(custom.ok ? { custom: custom.custom } : {}),
  };
}

/** What the API is sent for a field that the form leaves out when it is empty. */
const EMPTIED: Readonly<Record<string, unknown>> = { deepLinkUrl: null, roster: 'off' };

/**
 * Only what this form changed, so nobody else's change is undone, and what the box of the custom
 * parameters cannot show is never lost. `tried` was sent and got no answer, so it may be saved.
 */
function changedOf(
  values: ToolValues,
  tool: OutsideTool,
  tried: readonly ToolValues[],
  canEditCustom: boolean,
) {
  const body: Partial<ReturnType<typeof bodyOf>> = bodyOf(values);
  if (!canEditCustom) {
    delete body.custom;
  }
  const fields = fieldsToSend(body, bodyOf(valuesOf(tool)), tried.map(bodyOf)).filter(
    (field) => !(field === 'key' && keepsKey(values, tool)),
  );
  const change = Object.fromEntries(fields.map((field) => [field, body[field] ?? EMPTIED[field]]));
  const was = seenOf(tool, fields);
  return was ? { ...change, was } : change;
}

export const SEEN_TOOL_FIELDS = [
  'redirectUris',
  'custom',
  'loginUrl',
  'targetLinkUri',
  'deepLinkUrl',
  'roster',
] as const;

/** The API gets the prior value of each guarded field this form sends. */
function seenOf(tool: OutsideTool, fields: readonly string[]) {
  const sent = SEEN_TOOL_FIELDS.filter((field) => fields.includes(field));
  return sent.length > 0
    ? Object.fromEntries(sent.map((field) => [field, tool[field] ?? null]))
    : null;
}

const KEY_FIELDS: Readonly<Record<string, PlainField>> = {
  'key.url': 'keyUrl',
  'key.key': 'keyText',
};

/**
 * The fields that paths such as `body.loginUrl`, `redirectUris.0` or `key.url` are about. The box
 * of the custom parameters is not among them: it can only point at a line it finds wrong itself.
 */
export function fieldsOf(paths: readonly string[]): PlainField[] {
  const named = paths.map((path) => {
    const plain = path.replace(/^body\./, '');
    return KEY_FIELDS[plain] ?? plain.split('.')[0];
  });
  return PLAIN_FIELDS.filter((field) => named.includes(field));
}

export type ToolCheck =
  { ok: true; body: LtiToolInput | LtiToolChange } | { ok: false; fields: ToolField[] };

function wrongFields(
  { redirectUris }: ToolValues,
  issues: readonly { path: readonly PropertyKey[] }[],
): PlainField[] {
  const fields = fieldsOf(issues.map(({ path }) => path.join('.')));
  const copied = redirectUris.trim() === '';
  // A redirect address that was left empty is the launch address, and only that one is wrong.
  return fields.filter((field) => !(copied && field === 'redirectUris'));
}

/** The API takes no empty change, and the form may have none. */
const readChange = (body: object) =>
  Object.keys(body).length === 0
    ? { success: true as const, data: {}, error: undefined }
    : LtiToolChange.safeParse(body);

/** The form by the rules the API uses. Of a tool that is there only the changes; empty for none. */
export function checkTool(
  values: ToolValues,
  tool: OutsideTool | null,
  tried: readonly ToolValues[] = [],
): ToolCheck {
  const canEditCustom = customIsEditable(tool);
  const body = tool ? changedOf(values, tool, tried, canEditCustom) : bodyOf(values);
  const isCustomRight = !canEditCustom || readCustom(values.custom).ok;
  const checked = tool ? readChange(body) : LtiToolInput.safeParse(body);
  if (checked.success && isCustomRight) {
    return { ok: true, body: checked.data };
  }
  const plain = wrongFields(values, checked.error?.issues ?? []);
  return { ok: false, fields: isCustomRight ? plain : [...plain, 'custom'] };
}
