'use client';

import { Button, MakerIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import {
  StateActions,
  StateBody,
  StateMain,
  StateRoot,
  StateTile,
  StateTitle,
} from '../../../../admin/_ui/StateCard.styles';

/** Asks before the browser changes from one person to another. */
export function AskFirst({ name, action }: { name: string | null; action: string }): JSX.Element {
  return (
    <StateMain>
      <StateRoot>
        <StateTile aria-hidden="true">
          <MakerIcon name="person" size={24} />
        </StateTile>
        <StateTitle>{name ?? 'Somebody'} is signed in here</StateTitle>
        <StateBody>
          To open the course from your other LMS, we sign {name ?? 'them'} out of this browser
          first.
        </StateBody>
        <form action={action} method="post">
          <StateActions>
            <Button type="submit" name="answer" value="open">
              Sign out and open the course
            </Button>
            <Button type="submit" name="answer" value="stay" variant="secondary">
              Stay signed in
            </Button>
          </StateActions>
        </form>
      </StateRoot>
    </StateMain>
  );
}
