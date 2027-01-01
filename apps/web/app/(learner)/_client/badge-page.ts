import { BadgePage } from '@open-lms/contracts';
import { z } from 'zod';
import { callLearnerApi, type ClientResult } from './learner-api';

const pathOf = (id: string): string => `/me/badges/${id}/page`;

/** Makes a badge public. One that is public already keeps its address. */
export const openBadgePage = (id: string): Promise<ClientResult<BadgePage>> =>
  callLearnerApi({ method: 'POST', path: pathOf(id), shape: BadgePage });

/** Takes the page away, and its address for good. */
export const closeBadgePage = (id: string): Promise<ClientResult<null>> =>
  callLearnerApi({ method: 'DELETE', path: pathOf(id), shape: z.null() });
