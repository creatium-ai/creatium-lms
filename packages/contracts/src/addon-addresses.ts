import { addonTool, TOOL_PART, type AddonFile } from './addons.js';

const hostOf = (address: string): string => new URL(address).hostname;

/** The hosts it really runs at: where people are sent, and where its key is. Each once. */
export function addonRunsAt(file: AddonFile): string[] {
  const { loginUrl, redirectUris, targetLinkUri, deepLinkUrl, key } = addonTool(file);
  const addresses = [loginUrl, ...redirectUris, targetLinkUri, deepLinkUrl ?? [], key.url].flat();
  return [...new Set(addresses.map(hostOf))];
}

/** The host that its webhook messages go to. */
export const addonToldAt = ({ open_lms_addon: { webhook } }: AddonFile): string | undefined =>
  webhook && hostOf(webhook.url);

/** The parts of the file with an address that is sent in the clear, by the names its maker knows. */
export function partsWithoutHttps(file: AddonFile): string[] {
  const { loginUrl, redirectUris, targetLinkUri, deepLinkUrl, key } = addonTool(file);
  const isPlain = (address: string | undefined): boolean => address?.startsWith('https:') === false;
  // A picker without an address of its own has that of the lessons.
  const picker = deepLinkUrl === targetLinkUri ? undefined : deepLinkUrl;
  const found: readonly [string, boolean][] = [
    ['initiate_login_uri', isPlain(loginUrl)],
    ['redirect_uris', redirectUris.some(isPlain)],
    ['jwks_uri', isPlain(key.url)],
    [`${TOOL_PART}.target_link_uri`, isPlain(targetLinkUri)],
    [`${TOOL_PART}.messages`, isPlain(picker)],
  ];
  return found.flatMap(([part, isWrong]) => (isWrong ? part : []));
}
