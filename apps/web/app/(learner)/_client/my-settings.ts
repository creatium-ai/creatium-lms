import { ConnectorList, MyName } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/** The person's accounts as they are stored now. */
export const readConnectors = (): Promise<ClientResult<ConnectorList>> =>
  callLearnerApi({ method: 'GET', path: '/me/connectors', shape: ConnectorList });

/** The person's name as it is stored now. */
export const readMyName = (): Promise<ClientResult<MyName>> =>
  callLearnerApi({ method: 'GET', path: '/me/name', shape: MyName });
