'use client';

import { RadioGroup, type RadioOption } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { AFTER_COPY } from './after-copy';
import { ASSIGN_COPY as C } from './assign-copy';
import { AudiencePicker } from './AudiencePicker';
import { CoursePicker } from './CoursePicker';
import type { Assign } from './useAssign';

type Way = 'members' | 'finishers';
const WAYS: readonly RadioOption[] = [
  { value: 'members' satisfies Way, label: C.members },
  { value: 'finishers' satisfies Way, label: AFTER_COPY.choice },
];

interface PickerProps {
  courseId: string;
  assign: Assign;
}

function Finishers({ courseId, assign }: PickerProps): JSX.Element {
  const { choice, saving, choose } = assign;
  return (
    <CoursePicker
      label={AFTER_COPY.field}
      not={courseId}
      picked={choice === null ? null : { id: choice.audience.id, title: choice.picked }}
      disabled={saving}
      onPick={({ id, title }) =>
        choose({
          courseId,
          audience: { kind: 'course', id, name: title },
          includeBelow: true,
          picked: title,
        })
      }
    />
  );
}

function Members({ courseId, assign }: PickerProps): JSX.Element {
  const { choice, saving, choose } = assign;
  const audience = choice?.audience;
  return (
    <AudiencePicker
      picked={audience === undefined || audience.kind === 'course' ? null : audience}
      disabled={saving}
      onPick={(picked) =>
        choose({ courseId, audience: picked, includeBelow: true, picked: picked.name })
      }
    />
  );
}

/** Who gets the course: a group or team, or whoever finishes another course. */
export function WhoGets(props: PickerProps): JSX.Element {
  const { saving, clear } = props.assign;
  const [way, setWay] = useState<Way>('members');
  return (
    <>
      <RadioGroup
        label={C.who}
        options={WAYS}
        value={way}
        disabled={saving}
        onChange={(value) => {
          // The group also tells of a press on what is chosen already: nothing changes then.
          if (value === way) {
            return;
          }
          setWay(value === 'finishers' ? 'finishers' : 'members');
          clear();
        }}
      />
      {way === 'finishers' ? <Finishers {...props} /> : <Members {...props} />}
    </>
  );
}
