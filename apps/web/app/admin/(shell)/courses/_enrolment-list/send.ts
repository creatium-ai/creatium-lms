import { EnrolmentListCheckResponse, EnrolmentListResponse } from '@open-lms/contracts';
import { sender } from '../../people/_import/send';

const PATH = '/admin-api/courses/assign/list';

/** Asks what the list would change. */
export const sendCheck = sender(`${PATH}/check`, EnrolmentListCheckResponse);

/** Sends the list again, to be saved as the check showed it. Leaving the page does not stop it. */
export const sendList = (bytes: Blob, seen: string) =>
  sender(`${PATH}?seen=${seen}`, EnrolmentListResponse)(bytes, new AbortController().signal);
