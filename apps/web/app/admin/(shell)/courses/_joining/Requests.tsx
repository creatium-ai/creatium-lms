'use client';

import type { AnswerRequestsBody, CourseRequests } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { refreshAfterChange, unlessOld } from '../../../../_update/old-page';
import { ChangeMessage, type SectionMessage } from '../_course/section-parts';
import { answeredText, REQUESTS_COPY as C } from './copy';
import { RequestList, type SendAnswer } from './RequestList';
import * as S from './requests-styles';

interface Props {
  courseId: string;
  view: CourseRequests;
  answer: (courseId: string, answer: AnswerRequestsBody) => ReturnType<SendAnswer>;
}

/** Who asked for the course and who waits for a place. Nothing is here while nobody does. */
export function Requests({ courseId, view, answer }: Props): JSX.Element {
  const router = useRouter();
  const [message, setMessage] = useState<SectionMessage | null>(null);
  const send: SendAnswer = async (given) => {
    setMessage(null);
    const answered = await unlessOld(answer(courseId, given), null);
    const text = answered ? answeredText(answered, given.from) : C.failed;
    setMessage({ text, ok: answered !== null });
    refreshAfterChange(router);
    return answered;
  };
  const { requests, waitlist, places, taken } = view;
  const shared = { send, full: places !== null && taken >= places };
  return (
    <S.Parts>
      <ChangeMessage message={message} />
      {requests.total > 0 ? <RequestList kind="requests" {...requests} {...shared} /> : null}
      {waitlist.total > 0 ? <RequestList kind="waitlist" {...waitlist} {...shared} /> : null}
    </S.Parts>
  );
}
