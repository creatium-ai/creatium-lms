import { LtiToolChange, LtiToolInput, type LtiField } from '@open-lms/contracts';
import { fitsLines, linesOf as customLines, readCustom } from './custom';
import type { OutsideTool } from './tool';

export type KeyKind = LtiToolInput['key']['kind'];

/** The form as it is typed. */
export interface ToolValues {
  name: string;
  loginUrl: string;
  targetLinkUri: string;
  /** One on each line; empty means the launch address. */
  redirectUris: string;
  keyKind: KeyKind;
  keyUrl: string;
  keyText: string;
  /** One name=value on each line. */
  custom: string;
  allowedFields: readonly LtiField[];
}

/** The fields something can be wrong with, in the order they are on the page. */
const PLAIN_FIELDS = [
  'name',
  'loginUrl',
  'targetLinkUri',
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
  redirectUris: '',
  keyKind: 'jwks_url',
  keyUrl: '',
  keyText: '',
  custom: '',
  allowedFields: [],
};

const shownCustom = (tool: OutsideTool | null): string =>
  tool && fitsLines(tool.custom) ? customLines(tool.custom) : '';

export function valuesOf(tool: OutsideTool | null): ToolValues {
  if (tool === null) {
    return EMPTY;
  }
  return {
    name: tool.name,
    loginUrl: tool.loginUrl,
    targetLinkUri: tool.targetLinkUri,
    redirectUris: tool.redirectUris.join('\n'),
    keyKind: tool.keyUrl === null ? 'public_key' : 'jwks_url',
    keyUrl: tool.keyUrl ?? '',
    keyText: '',
    custom: shownCustom(tool),
    allowedFields: tool.allowedFields,
  };
}

const linesOf = (text: string): string[] => [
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

/** Only when the box was changed, so what it cannot show is never lost. */
function changedCustom({ custom }: ToolValues, tool: OutsideTool | null) {
  const read = readCustom(custom);
  return read.ok && custom !== shownCustom(tool) ? { custom: read.custom } : {};
}

function bodyOf(values: ToolValues, tool: OutsideTool | null) {
  const launch = values.targetLinkUri.trim();
  const redirects = linesOf(values.redirectUris);
  return {
    name: values.name,
    loginUrl: values.loginUrl.trim(),
    targetLinkUri: launch,
    redirectUris: redirects.length > 0 ? redirects : [launch],
    allowedFields: [...values.allowedFields],
    ...(keepsKey(values, tool) ? {} : { key: keyOf(values) }),
    ...changedCustom(values, tool),
  };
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

/** The form by the rules the API uses. */
export function checkTool(values: ToolValues, tool: OutsideTool | null): ToolCheck {
  const checked = (tool ? LtiToolChange : LtiToolInput).safeParse(bodyOf(values, tool));
  const isCustomRight = readCustom(values.custom).ok;
  if (checked.success && isCustomRight) {
    return { ok: true, body: checked.data };
  }
  const fields = fieldsOf((checked.error?.issues ?? []).map(({ path }) => path.join('.')));
  const copied = values.redirectUris.trim() === '';
  // A redirect address that was left empty is the launch address, and only that one is wrong.
  const plain = fields.filter((field) => !(copied && field === 'redirectUris'));
  return { ok: false, fields: isCustomRight ? plain : [...plain, 'custom'] };
}
