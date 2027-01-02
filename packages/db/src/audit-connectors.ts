import {
  MEETING_SERVER_DETAILS,
  MEETING_SERVER_TARGETS,
  type MeetingServerAudit,
} from './audit-meeting-server.js';
import { count } from './audit-people.js';

interface OfProvider {
  provider: string;
}

// Records from before the count have none.
type AppRemoved = OfProvider & { disconnected?: string };

/** The connector records. Each keeps the provider's name and nothing about the account. */
export interface ConnectorDetails extends MeetingServerAudit {
  'connector.connected': OfProvider;
  'connector.disconnected': OfProvider;
  'connector.own_connected': OfProvider;
  'connector.own_disconnected': OfProvider;
  'connector_app.saved': OfProvider;
  'connector_app.removed': AppRemoved;
  /** Someone's own account, ended because they left. About them, so the log can say whose it was. */
  'person.account_disconnected': OfProvider;
}

type ConnectorAction = keyof ConnectorDetails;

const PROVIDER_NAME = /^[a-z][a-z0-9_]{0,63}$/;

const provider = (given: OfProvider): OfProvider => {
  if (typeof given.provider !== 'string' || !PROVIDER_NAME.test(given.provider)) {
    throw new Error('audit: a provider is recorded by its name only');
  }
  return { provider: given.provider };
};

const appRemoved = ({ disconnected, ...given }: AppRemoved): AppRemoved => ({
  ...provider(given),
  ...(disconnected === undefined ? {} : { disconnected: count(disconnected) }),
});

export const CONNECTOR_DETAILS: {
  [A in ConnectorAction]: (given: ConnectorDetails[A]) => ConnectorDetails[A];
} = {
  'connector.connected': provider,
  'connector.disconnected': provider,
  'connector.own_connected': provider,
  'connector.own_disconnected': provider,
  'connector_app.saved': provider,
  'connector_app.removed': appRemoved,
  'person.account_disconnected': provider,
  ...MEETING_SERVER_DETAILS,
};

export const CONNECTOR_TARGETS: Record<ConnectorAction, string> = {
  'connector.connected': 'connector',
  'connector.disconnected': 'connector',
  'connector.own_connected': 'connector',
  'connector.own_disconnected': 'connector',
  'connector_app.saved': 'connector_app',
  'connector_app.removed': 'connector_app',
  'person.account_disconnected': 'person',
  ...MEETING_SERVER_TARGETS,
};
