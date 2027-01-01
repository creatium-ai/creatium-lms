'use client';

import { GIVE_COURSES_LIMITS, MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { Button, Checkbox, Notice, SearchField } from '@open-lms/maker-ui';
import { useRef, type JSX } from 'react';
import { DueField } from '../_due/DueField';
import * as S from '../_enrol/styles';
import { chosenCourses, GIVE_COPY as C } from './copy';
import { useCourses } from './useCourses';
import type { Give } from './useGive';

type Choosing = Pick<Give, 'courses' | 'setCourses' | 'due' | 'busy'>;
type Found = ReturnType<typeof useCourses>;
type ListProps = Choosing & { found: Found };

function Ticks({ found, courses, setCourses, busy }: ListProps): JSX.Element[] {
  const isFull = courses.size >= GIVE_COURSES_LIMITS.courses;
  const others = (id: string) => [...courses].filter(([other]) => other !== id);
  return found.courses.map(({ id, title }) => (
    <li key={id}>
      <Checkbox
        row
        label={title}
        checked={courses.has(id)}
        disabled={busy || (isFull && !courses.has(id))}
        onChange={(on) => setCourses(new Map(on ? [...others(id), [id, title]] : others(id)))}
      />
    </li>
  ));
}

function List(props: ListProps): JSX.Element {
  const { found } = props;
  const list = useRef<HTMLUListElement>(null);
  if (found.state === 'ready' && found.courses.length === 0) {
    return <S.Text role="status">{C.none}</S.Text>;
  }
  return (
    <>
      <S.People ref={list} tabIndex={-1} aria-label={C.list}>
        <Ticks {...props} />
      </S.People>
      {found.next === null ? null : (
        <Button
          variant="secondary"
          loading={found.state === 'loading'}
          onClick={() => {
            // The button goes with the last page, so the focus is on the list by then.
            list.current?.focus();
            found.load();
          }}
        >
          {C.more}
        </Button>
      )}
    </>
  );
}

/** How many are chosen, and why the courses are missing when they are. */
function Status({ found, courses, setCourses }: ListProps): JSX.Element {
  return (
    <>
      <S.Bar>
        <S.Text role="status">
          {found.state === 'loading' ? C.loading : chosenCourses(courses.size)}
        </S.Text>
        <S.Choices>
          <Button
            size="sm"
            variant="tertiary"
            aria-disabled={courses.size === 0 || undefined}
            onClick={() => setCourses(new Map())}
          >
            {C.clear}
          </Button>
        </S.Choices>
      </S.Bar>
      {found.state === 'failed' ? (
        <Notice
          tone="warning"
          role="alert"
          action={
            <Button size="sm" variant="secondary" onClick={found.load}>
              {C.retry}
            </Button>
          }
        >
          {C.failed}
        </Notice>
      ) : null}
    </>
  );
}

/** One due date for all, and the published courses to tick, across as many searches as it takes. */
export function ChooseCourses(props: Choosing): JSX.Element {
  const found = useCourses();
  return (
    <S.Stack>
      <DueField due={props.due} disabled={props.busy} />
      <SearchField
        aria-label={C.search}
        placeholder={C.search}
        size="md"
        maxLength={MAX_SEARCH_LENGTH}
        debounceMs={350}
        onChange={found.search}
      />
      <Status {...props} found={found} />
      <List {...props} found={found} />
    </S.Stack>
  );
}
