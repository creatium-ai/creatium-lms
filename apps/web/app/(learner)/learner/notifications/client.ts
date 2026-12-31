import { LearnerNotifications, UnopenedNotifications } from '@open-lms/contracts';
import { z } from 'zod';
import { callLearnerApi } from '../../_client/learner-api';

const path = '/me/notifications';
export const readCount = () =>
  callLearnerApi({
    method: 'GET',
    path: path + '/unopened',
    shape: UnopenedNotifications,
    timeoutMs: 3000,
  });

export const readMore = (cursor: string) =>
  callLearnerApi({
    method: 'GET',
    path: `${path}?cursor=${encodeURIComponent(cursor)}`,
    shape: LearnerNotifications,
  });

export const markRead = (id?: string) =>
  callLearnerApi({
    method: 'POST',
    path: path + '/opened',
    body: id ? { id } : { all: true },
    shape: z.null(),
  });
