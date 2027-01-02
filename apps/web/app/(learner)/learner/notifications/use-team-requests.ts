import type { AnswerTeamRequestBody, TeamRequest, TeamRequests } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { refreshAfterChange } from '../../../_update/old-page';
import { sendTeamAnswer } from '../../_client/team-requests';
import { doneText, GONE, isGone, whyNotAnswered } from './team-copy';

/** The requests that wait for the person, without those answered since the page was read. */
export function useTeamRequests(given: TeamRequests) {
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  const sending = useRef(false);
  const [answered, setAnswered] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const answer = async (request: TeamRequest, body: AnswerTeamRequestBody): Promise<void> => {
    // A second press can come before the button shows that it is busy.
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(request.id);
    setSaid(null);
    setProblem(null);
    const result = await sendTeamAnswer(request.id, body);
    sending.current = false;
    setBusy(null);
    if (!result.ok && !isGone(result.failure)) {
      setProblem(whyNotAnswered(result.failure));
      return;
    }
    setSaid(result.ok ? doneText(result.data.status, request) : GONE);
    setAnswered((before) => [...before, request.id]);
    // The buttons go with the request, so the keyboard goes on from the title.
    title.current?.focus();
    refreshAfterChange(router);
  };
  const requests = given.requests.filter(({ id }) => !answered.includes(id));
  return { title, requests, busy, said, problem, answer };
}
