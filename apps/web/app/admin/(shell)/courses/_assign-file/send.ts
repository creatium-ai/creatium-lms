import { AssignFileCheckResponse, AssignFileResponse } from '@open-lms/contracts';
import { sender } from '../../people/_import/send';

const PATH = '/admin-api/courses/assign';

/** Asks what the file would assign. */
export const sendCheck = sender(`${PATH}/check`, AssignFileCheckResponse);

/**
 * Sends the file again, to be saved as the check showed it. Never stopped by leaving the page: the
 * API saves every line in one go, whether or not the page hears of it.
 */
export const sendAssign = (bytes: Blob, seen: string) =>
  sender(`${PATH}?seen=${seen}`, AssignFileResponse)(bytes, new AbortController().signal);
