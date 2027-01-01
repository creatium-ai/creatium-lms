import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { Button, Checkbox, Notice, SearchField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as S from '../_enrol/styles';
import type { Member } from './change';
import { GROUPS_COPY as C, peopleText, whyText } from './groups-copy';
import { useCoursePeople } from './useCoursePeople';

/** Who was ticked or unticked, by their id. Whoever is as they were is not in it. */
export type Moves = ReadonlyMap<string, boolean>;

export function withMove(moves: Moves, { id, inGroup }: Member, on: boolean): Moves {
  const next = new Map(moves);
  if (on === inGroup) {
    next.delete(id);
  } else {
    next.set(id, on);
  }
  return next;
}

export interface GroupPeopleProps {
  courseId: string;
  /** Null for a group that is not made yet. */
  group: { id: string; people: number } | null;
  moves: Moves;
  onMove: (moves: Moves) => void;
  disabled: boolean;
}

/** How many are in it once this is saved. */
function countOf({ group, moves }: GroupPeopleProps): number {
  const moved = [...moves.values()];
  const added = moved.filter(Boolean).length;
  return (group?.people ?? 0) + added - (moved.length - added);
}

type Found = ReturnType<typeof useCoursePeople>;

function People({ found, moves, onMove, disabled }: GroupPeopleProps & { found: Found }) {
  return (
    <S.People aria-label={C.people} aria-busy={found.loading || undefined}>
      {found.people.map((person) => (
        <li key={person.id}>
          <Checkbox
            row
            label={person.name}
            description={person.email}
            checked={moves.get(person.id) ?? person.inGroup}
            disabled={disabled}
            onChange={(on) => onMove(withMove(moves, person, on))}
          />
        </li>
      ))}
    </S.People>
  );
}

/** What comes after the people found: that there are more, or that they could not be read. */
function Rest({ found }: { found: Found }): JSX.Element | null {
  if (found.failed) {
    const again = (
      <Button size="sm" variant="secondary" onClick={found.again}>
        {C.again}
      </Button>
    );
    return (
      <Notice tone="warning" role="alert" action={again}>
        {whyText(found.failed)}
      </Notice>
    );
  }
  return found.next === null ? null : (
    <Button variant="secondary" loading={found.loading} onClick={found.more}>
      {C.more}
    </Button>
  );
}

/** Everyone in the course, found by name and ticked into the group. */
export function GroupPeople(props: GroupPeopleProps): JSX.Element {
  const { courseId, group } = props;
  const found = useCoursePeople(courseId, group?.id ?? null);
  const isEmpty = !found.loading && !found.failed && found.people.length === 0;
  return (
    <S.Stack>
      <SearchField
        aria-label={C.search}
        placeholder={C.search}
        size="md"
        maxLength={MAX_SEARCH_LENGTH}
        debounceMs={350}
        onChange={found.search}
      />
      <S.Text role="status">{found.loading ? C.loading : peopleText(countOf(props))}</S.Text>
      {isEmpty ? <S.Text>{C.nobody}</S.Text> : null}
      <People {...props} found={found} />
      <Rest found={found} />
    </S.Stack>
  );
}
