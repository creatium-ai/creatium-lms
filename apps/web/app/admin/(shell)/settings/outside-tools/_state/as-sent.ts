import type { AddLtiToolBody, LtiTool } from '@open-lms/contracts';

const listed = (values: readonly string[]): string => JSON.stringify([...values].sort());

const lines = (custom: Record<string, string>): string =>
  listed(Object.entries(custom).map((line) => JSON.stringify(line)));

/** A pasted key comes back in another form, so only the address of one can be compared. */
const keyOf = ({ key }: AddLtiToolBody | LtiTool): string =>
  key.kind === 'jwks_url' ? key.url : key.kind;

const partsOf = (tool: AddLtiToolBody | LtiTool): string =>
  JSON.stringify([
    tool.name,
    tool.loginUrl,
    tool.targetLinkUri,
    listed(tool.redirectUris),
    lines(tool.custom),
    listed(tool.allowedFields),
    keyOf(tool),
  ]);

/** Whether the tool has what was sent: an earlier try may have been changed since. */
export const isAsSent = (tool: LtiTool, sent: AddLtiToolBody): boolean =>
  partsOf(tool) === partsOf(sent);
