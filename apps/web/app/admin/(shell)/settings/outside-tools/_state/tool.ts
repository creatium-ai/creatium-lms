import type { LtiRoster, LtiTool } from '@open-lms/contracts';

/** A tool as the page holds it. A key that was pasted is not in it: it is never shown again. */
export interface OutsideTool extends Pick<
  LtiTool,
  | 'id'
  | 'name'
  | 'loginUrl'
  | 'targetLinkUri'
  | 'deepLinkUrl'
  | 'redirectUris'
  | 'custom'
  | 'allowedFields'
  | 'platform'
> {
  /** Where the tool publishes its key; null when an admin pasted it. */
  keyUrl: string | null;
  /** Whether it may read who is in a course. */
  roster: LtiRoster;
}

export function toOutsideTool(tool: LtiTool): OutsideTool {
  const { id, name, loginUrl, targetLinkUri, redirectUris, custom, allowedFields } = tool;
  const { platform, key } = tool;
  return {
    id,
    name,
    loginUrl,
    targetLinkUri,
    ...(tool.deepLinkUrl && { deepLinkUrl: tool.deepLinkUrl }),
    redirectUris,
    custom,
    allowedFields,
    roster: tool.roster ?? 'off',
    platform,
    keyUrl: key.kind === 'jwks_url' ? key.url : null,
  };
}
