import { ConnectorList, MyLanguage, MyName } from '@open-lms/contracts';
import type { ChoiceWays } from '../../_language/use-choice';
import { callLearnerApi, type ClientResult } from './learner-api';
import { mayBeSaved } from './may-be-saved';

/** The person's accounts as they are stored now. */
export const readConnectors = (): Promise<ClientResult<ConnectorList>> =>
  callLearnerApi({ method: 'GET', path: '/me/connectors', shape: ConnectorList });

/** The person's name as it is stored now. */
export const readMyName = (): Promise<ClientResult<MyName>> =>
  callLearnerApi({ method: 'GET', path: '/me/name', shape: MyName });

const LANGUAGE = { path: '/me/language', shape: MyLanguage } as const;

/** How the person's own language is saved, and read again when no clear answer came. */
export const MY_LANGUAGE: ChoiceWays = {
  async save(language) {
    const result = await callLearnerApi({ ...LANGUAGE, method: 'POST', body: { language } });
    if (result.ok) {
      return { choice: result.data.own };
    }
    return mayBeSaved(result.failure) ? 'unsure' : 'failed';
  },
  async read() {
    const result = await callLearnerApi({ ...LANGUAGE, method: 'GET' });
    return result.ok ? { choice: result.data.own } : null;
  },
};
