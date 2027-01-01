import type { JSX } from 'react';
import { LearnerStateScreen } from '../../(learner)/_ui/LearnerMessage';
import type { MessageKind } from '../../(learner)/_ui/state-copy';
import { problemPath, type SignInProblem } from '../../_auth/answers';
import { SIGN_IN_PATH } from '../../_auth/session';
import { pageTexts } from '../../_language/page-language';
import { ENTRY_WORDS } from '../../admin/_entry/words';
import { StateMain } from '../../admin/_ui/StateCard.styles';

const KINDS: Readonly<Record<SignInProblem, MessageKind>> = {
  failed: 'sign_in_failed',
  unavailable: 'sign_in_unavailable',
  not_configured: 'sign_in_not_configured',
  other_lms: 'other_lms_failed',
};

export const generateMetadata = async () => ({ title: (await pageTexts(ENTRY_WORDS)).signIn });

/** Why sign-in did not finish, with a way to start again. */
export default async function SignInProblemPage(props: {
  searchParams: Promise<{ reason?: string | string[]; retry?: string | string[] }>;
}): Promise<JSX.Element> {
  const { reason, retry } = await props.searchParams;
  const known = typeof reason === 'string' && Object.hasOwn(KINDS, reason);
  const problem = known ? (reason as SignInProblem) : 'failed';
  // Include the retry reference even when the form is submitted before JavaScript loads.
  const returnTo = problemPath(problem, typeof retry === 'string' ? retry : undefined);
  return (
    <StateMain>
      <LearnerStateScreen
        kind={KINDS[problem]}
        signInPath={SIGN_IN_PATH}
        signInReturnTo={returnTo}
        signOutPath={null}
      />
    </StateMain>
  );
}
