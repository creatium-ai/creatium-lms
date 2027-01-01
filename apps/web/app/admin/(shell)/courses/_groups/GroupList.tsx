import type { CourseGroup, CourseGroups, CourseGroupSet } from '@open-lms/contracts';
import { Button, Dialog, Notice, RowList } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import * as Enrol from '../_enrol/styles';
import type { Why } from './change';
import { GROUPS_COPY as C, groupsText, peopleText, whyText } from './groups-copy';
import * as S from './styles';

/** What is open over the page. */
export type Step =
  | { at: 'list' | 'split' }
  | { at: 'group'; group: CourseGroup | null }
  | { at: 'set'; set: CourseGroupSet | null };

/** With one group there is nothing to put together. */
const FEWEST = 2;

export interface GroupListProps {
  lists: CourseGroups | null;
  failed: Why | null;
  /** What was just done. */
  said: string;
  opener: RefObject<HTMLButtonElement | null>;
  onRetry: () => void;
  onStep: (step: Step) => void;
  onClose: () => void;
}

function Groups({ groups, onStep }: { groups: CourseGroup[] } & Pick<GroupListProps, 'onStep'>) {
  return groups.length === 0 ? (
    <Enrol.Text>{C.none}</Enrol.Text>
  ) : (
    <RowList
      aria-label={C.list}
      items={groups.map((group) => ({
        key: group.id,
        title: group.name,
        caption: peopleText(group.people),
        onClick: () => onStep({ at: 'group', group }),
      }))}
    />
  );
}

function Sets({ sets, onStep }: { sets: CourseGroupSet[] } & Pick<GroupListProps, 'onStep'>) {
  return (
    <S.Part aria-label={C.sets}>
      <S.Title>{C.sets}</S.Title>
      {sets.length === 0 ? (
        <Enrol.Text>{C.setsHint}</Enrol.Text>
      ) : (
        <RowList
          aria-label={C.sets}
          items={sets.map((set) => ({
            key: set.id,
            title: set.name,
            caption: `${groupsText(set.groupIds.length)}, ${peopleText(set.people)}`,
            onClick: () => onStep({ at: 'set', set }),
          }))}
        />
      )}
      <Button
        size="sm"
        variant="tertiary"
        edge="start"
        onClick={() => onStep({ at: 'set', set: null })}
      >
        {C.newSet}
      </Button>
    </S.Part>
  );
}

function Body({ lists, failed, onRetry, onStep }: GroupListProps): JSX.Element {
  if (failed) {
    const again = (
      <Button size="sm" variant="secondary" onClick={onRetry}>
        {C.again}
      </Button>
    );
    return (
      <Notice tone="warning" role="alert" action={again}>
        {whyText(failed)}
      </Notice>
    );
  }
  if (lists === null) {
    return <Enrol.Text role="status">{C.loading}</Enrol.Text>;
  }
  const { groups, sets } = lists;
  return (
    <>
      <Groups {...{ groups, onStep }} />
      {groups.length >= FEWEST || sets.length > 0 ? <Sets {...{ sets, onStep }} /> : null}
    </>
  );
}

/** The groups of the course, and the ways to make more. */
export function GroupList(props: GroupListProps): JSX.Element {
  const { lists, said, opener, onStep, onClose } = props;
  const actions = lists ? (
    <>
      <Button variant="secondary" onClick={() => onStep({ at: 'split' })}>
        {C.split}
      </Button>
      <Button onClick={() => onStep({ at: 'group', group: null })}>{C.newGroup}</Button>
    </>
  ) : undefined;
  return (
    <Dialog
      open
      size="form"
      title={C.title}
      onClose={onClose}
      returnFocus={opener}
      actions={actions}
    >
      <Enrol.Stack>
        {said ? <Enrol.Text role="status">{said}</Enrol.Text> : null}
        <Body {...props} />
      </Enrol.Stack>
    </Dialog>
  );
}
