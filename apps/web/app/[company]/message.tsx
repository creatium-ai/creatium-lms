import { LearnerStateScreen } from '../(learner)/_ui/LearnerMessage';
import { StateMain } from '../admin/_ui/StateCard.styles';

/** A message on a page of its own, without the frame of a signed-in page around it. */
export const CompanyMessage = ({ kind }: { kind: 'address_not_found' | 'unreachable' }) => (
  <StateMain>
    <LearnerStateScreen kind={kind} signInPath={null} signOutPath={null} />
  </StateMain>
);
