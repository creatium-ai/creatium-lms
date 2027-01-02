import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { JSX } from 'react';
import { problemPath } from '../../../../_auth/answers';
import { ltiPath, waitingVisit } from '../../../../_auth/waiting-visit';
import { whoIsHere } from '../../../../_auth/who-is-here';
import { AskFirst } from './AskFirst';

export const metadata = { title: 'Open the course' };

/** Shown when somebody comes from another LMS and another person is signed in to this browser. */
export default async function AskFirstPage(props: {
  params: Promise<{ sharedId: string }>;
}): Promise<JSX.Element> {
  const { sharedId } = await props.params;
  const jar = await cookies();
  const visit = waitingVisit(jar);
  if (visit === null) {
    redirect(problemPath('other_lms'));
  }
  const here = await whoIsHere(jar, visit.token);
  const next = ltiPath(sharedId, 'continue');
  if (typeof here === 'string') {
    redirect(next);
  }
  return <AskFirst name={here.name} action={next} />;
}
