import { addonTool, TOOL_PART, type AddonFile } from './addons.js';

/** As a person reads it: with its port, when it is not the usual one. */
const shownHost = (address: string): string => new URL(address).host;
/** The hosts of these addresses for a person to read, each once. */
export const shownHosts = (addresses: readonly (string | null | undefined)[]): string[] => [
  ...new Set(addresses.flatMap((address) => (address ? shownHost(address) : []))),
];

/** Where people are sent, and where its key is. */
export function addonAddresses(file: AddonFile): string[] {
  const { loginUrl, redirectUris, targetLinkUri, deepLinkUrl, key } = addonTool(file);
  return [loginUrl, ...redirectUris, targetLinkUri, deepLinkUrl ?? [], key.url].flat();
}

/** The hosts it really runs at. */
export const addonRunsAt = (file: AddonFile): string[] => shownHosts(addonAddresses(file));

/** The host that its webhook messages go to. */
export const addonToldAt = ({ open_lms_addon: { webhook } }: AddonFile): string | undefined =>
  webhook && shownHost(webhook.url);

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
