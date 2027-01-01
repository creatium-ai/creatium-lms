import type { CreateNotificationBody, NotificationReach } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import { useEffect, useState } from 'react';
import { reachAction } from './audience-actions';
import { countPeople } from './copy';

type Reach = NotificationReach | null;

/** Asks once for each draft that is ready who can open its course. Sending waits for the answer. */
export function useLinkCheck(body?: CreateNotificationBody) {
  const [answer, take] = useState<{ body: CreateNotificationBody; reach: Reach }>();
  useEffect(() => {
    if (!body?.courseId) {
      return;
    }
    let live = true;
    void reachAction({ audience: body.audience, courseId: body.courseId })
      .catch(() => null)
      .then((reach) => live && take({ body, reach }));
    return () => {
      live = false;
    };
  }, [body]);
  if (!body?.courseId) {
    return { checking: false, warnings: [] };
  }
  return answer?.body === body
    ? { checking: false, warnings: warningsOf(answer.reach) }
    : { checking: true, warnings: [] };
}

function warningsOf(reach: Reach): string[] {
  if (!reach) {
    return ['We could not check who can open the linked course.'];
  }
  const { published, recipients, notOnCourse } = reach;
  return [
    ...(published
      ? []
      : ['The linked course is a draft. Nobody can open it until it is published.']),
    ...(notOnCourse
      ? [
          `Not on the linked course: ${notOnCourse} of ${countPeople(recipients)}. They get the message without the link.`,
        ]
      : []),
  ];
}

export function LinkCheck({ checking, warnings }: ReturnType<typeof useLinkCheck>) {
  return (
    <div role="status">
      {checking && 'Checking the linked course'}
      {warnings.length > 0 && (
        <Notice tone="warning">
          {warnings.map((warning) => (
            <div key={warning}>{warning}</div>
          ))}
        </Notice>
      )}
    </div>
  );
}
