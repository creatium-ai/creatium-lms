'use client';

import { RadioGroup, type RadioOption } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { AFTER_COPY } from './after-copy';
import { ASSIGN_COPY as C } from './assign-copy';
import { AudiencePicker } from './AudiencePicker';
import { CoursePicker } from './CoursePicker';
import type { Assign } from './useAssign';

type Way = 'members' | 'finishers' | 'enrolled';
const WAYS: readonly RadioOption[] = [
  { value: 'members' satisfies Way, label: C.members },
  { value: 'finishers' satisfies Way, label: AFTER_COPY.choice },
  { value: 'enrolled' satisfies Way, label: AFTER_COPY.enrolledChoice },
];

interface PickerProps {
  courseId: string;
  assign: Assign;
}

interface OtherCourseProps extends PickerProps {
  enrolled?: true;
}

/** Whoever finishes the chosen course, or with `enrolled` whoever is in it. */
function OtherCourse({ courseId, assign, enrolled }: OtherCourseProps): JSX.Element {
  const { choice, saving, choose } = assign;
  return (
    <CoursePicker
      label={enrolled ? AFTER_COPY.enrolledField : AFTER_COPY.field}
      not={courseId}
      picked={choice === null ? null : { id: choice.audience.id, title: choice.picked }}
      disabled={saving}
      onPick={({ id, title }) =>
        choose({
          courseId,
          audience: { kind: 'course', id, name: title, ...(enrolled && { enrolled }) },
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

/** Who gets the course: a group or team, or whoever finishes or is in another course. */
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
          setWay(value as Way);
          clear();
        }}
      />
      {way === 'members' ? (
        <Members {...props} />
      ) : (
        <OtherCourse key={way} {...props} enrolled={way === 'enrolled' ? true : undefined} />
      )}
    </>
  );
}
