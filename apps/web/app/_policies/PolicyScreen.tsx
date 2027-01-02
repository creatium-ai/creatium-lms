import type { JSX } from 'react';
import { MidwayRoot } from '../(learner)/_course/CourseView.styles';
import { SIGN_OUT_PATH } from '../_auth/session';
import { StateMain } from '../admin/_ui/StateCard.styles';
import { AcceptPolicy } from './AcceptPolicy';
import type { OpenPolicy } from './open-policy';

/** In the frame of the person's theme, in place of the page they asked for. */
export const LearnerPolicy = ({ policy }: { policy: OpenPolicy }): JSX.Element => (
  <MidwayRoot>
    <AcceptPolicy policy={policy} signOutPath={SIGN_OUT_PATH} />
  </MidwayRoot>
);

/** In place of the admin area: without its menu, there is nothing to pass it by. */
export const AdminPolicy = ({ policy }: { policy: OpenPolicy }): JSX.Element => (
  <StateMain>
    <AcceptPolicy policy={policy} signOutPath={SIGN_OUT_PATH} />
  </StateMain>
);

/** For a page that is opened in a frame drawn before there was anything to accept. */
export const StalePolicy = ({ policy }: { policy: OpenPolicy }): JSX.Element => (
  <AcceptPolicy stale policy={policy} signOutPath={SIGN_OUT_PATH} />
);
