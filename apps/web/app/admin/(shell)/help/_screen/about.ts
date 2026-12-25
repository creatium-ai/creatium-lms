import { HELP_PATH } from '../../../_menu/settings-entries';
import { PAID } from './copy';

const ABOUT_PAID = 'paid';

/** The form with its subject filled in. */
export const TALK_PATH = `${HELP_PATH}/ask?about=${ABOUT_PAID}`;

/** The subject an address asks for. Only a name of ours, never words from the address. */
export const subjectFor = (about: string | string[] | undefined): string =>
  about === ABOUT_PAID ? PAID : '';
