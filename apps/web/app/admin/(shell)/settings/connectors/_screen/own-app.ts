import type { Source } from './sources';

/** Where a company makes its own app, and what is still to do there. */
export interface OwnApp {
  /** What the button that opens it is called. */
  at: string;
  href: string;
  /** The form there comes filled in, so there is no address to copy. */
  filled: boolean;
}

const PLACES: Readonly<Record<string, Omit<OwnApp, 'filled'>>> = {
  google_drive: { at: 'Google', href: 'https://console.cloud.google.com/auth/clients' },
  google_calendar: { at: 'Google', href: 'https://console.cloud.google.com/auth/clients' },
  onedrive: { at: 'Microsoft', href: 'https://entra.microsoft.com/' },
  outlook_calendar: { at: 'Microsoft', href: 'https://entra.microsoft.com/' },
  notion: { at: 'Notion', href: 'https://app.notion.com/developers/connections' },
  jira: { at: 'Jira', href: 'https://developer.atlassian.com/console/myapps/' },
  salesforce: { at: 'Salesforce', href: 'https://login.salesforce.com/' },
  hubspot: { at: 'HubSpot', href: 'https://app.hubspot.com/' },
};

const addressOf = (base: string, query: Record<string, string>): string =>
  `${base}?${new URLSearchParams(query)}`;

// https://linear.app/developers/oauth-app-manifests
const linear = (returnUrl: string): string =>
  addressOf('https://linear.app/settings/api/applications/new', {
    distribution: 'private',
    'developer.name': 'Our company',
    'oauth.client_name': 'Learning',
    'oauth.client_uri': new URL(returnUrl).origin,
    'oauth.grant_types': 'authorization_code',
    'oauth.redirect_uris': returnUrl,
  });

// https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-using-url-parameters
// Public, because the page is for the admin's own account and the company has to install it too.
const github = (returnUrl: string, mark: string): string =>
  addressOf('https://github.com/settings/apps/new', {
    // GitHub refuses a name that anyone else already uses.
    name: `Learning ${mark}`,
    url: new URL(returnUrl).origin,
    'callback_urls[]': returnUrl,
    public: 'true',
    webhook_active: 'false',
    issues: 'read',
    pull_requests: 'read',
  });

/** `mark` makes a name that nobody else has; the same one gives the same address. */
export function ownAppOf({ id, returnUrl }: Source, mark: string): OwnApp | null {
  if (id === 'linear') {
    return { at: 'Linear', href: linear(returnUrl), filled: true };
  }
  if (id === 'github') {
    return { at: 'GitHub', href: github(returnUrl, mark), filled: true };
  }
  const place = PLACES[id];
  return place === undefined ? null : { ...place, filled: false };
}

/** Said while another client ID is typed than the one in use, before it is saved. */
export const otherAppText = ({ clientId }: Source, typed: string): string | undefined =>
  clientId === null || typed.trim() === '' || typed.trim() === clientId
    ? undefined
    : 'With another client ID, everyone who is connected has to connect again.';

const GUIDE_URL = 'https://github.com/creatium-ai/creatium-lms/blob/main/docs/connectors.md';

/** The part of the guide about one provider. Its heading there is the name and the id. */
export const guideTo = ({ id, name }: Source): string =>
  `${GUIDE_URL}#${name.toLowerCase().replaceAll(' ', '-')}-${id}`;

/** What the admin does, in the order they do it. */
export function stepsText(own: OwnApp | null, { name, uses }: Source): string {
  const at = own?.at ?? name;
  const steps = own?.filled
    ? `Make an app at ${at}. The form there is already filled in, so you only save it. Then paste its ID and secret here.`
    : `Make an app at ${at}, then paste its ID and secret here. ${at} also asks for one address: copy it here and paste it there.`;
  return uses === 'ready_made'
    ? `${steps} Everyone who is connected will have to connect again.`
    : steps;
}
