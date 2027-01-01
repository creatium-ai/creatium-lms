'use client';

import { Button } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useRef, useState, type JSX, type RefObject } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { GroupList, type Step } from './GroupList';
import { GROUPS_COPY as C } from './groups-copy';
import { OneGroup } from './OneGroup';
import { OneSet } from './OneSet';
import { SplitEvenly } from './SplitEvenly';
import * as S from './styles';
import { useCourseGroups } from './useCourseGroups';

interface PanelProps {
  courseId: string;
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

/** One dialog at a time: the list, or one thing of it. */
function Panel({ courseId, opener, onClose }: PanelProps): JSX.Element {
  const router = useRouter();
  const { lists, failed, read } = useCourseGroups(courseId);
  const [step, setStep] = useState<Step>({ at: 'list' });
  const [said, say] = useState('');
  const go = (next: Step) => {
    say('');
    setStep(next);
  };
  const shared = {
    courseId,
    opener,
    onClose,
    onBack: () => go({ at: 'list' }),
    onDone: (words: string) => {
      setStep({ at: 'list' });
      say(words);
      read();
      refreshAfterChange(router);
    },
  };
  switch (step.at) {
    case 'group':
      return <OneGroup {...shared} group={step.group} />;
    case 'set':
      return <OneSet {...shared} set={step.set} groups={lists?.groups ?? []} />;
    case 'split':
      return <SplitEvenly {...shared} />;
    default:
      return <GroupList {...{ lists, failed, said, opener, onClose }} onRetry={read} onStep={go} />;
  }
}

/** The way to the groups inside a course, for who may say who is in it. */
export function CourseGroups({ courseId }: { courseId: string }): JSX.Element {
  const [isOpen, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <S.Line>
      <Button
        ref={opener}
        size="sm"
        variant="tertiary"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {C.button}
      </Button>
      {isOpen ? <Panel {...{ courseId, opener }} onClose={() => setOpen(false)} /> : null}
    </S.Line>
  );
}
