'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { Button, Checkbox, Notice, SearchField } from '@open-lms/maker-ui';
import { useRef, type JSX } from 'react';
import { DueField } from '../_due/DueField';
import * as S from '../_enrol/styles';
import { chosenCourses, courseLabel, GIVE_COPY as C, mostCourses, ruleText } from './copy';
import { useCourses } from './useCourses';
import type { Give } from './useGive';

interface Choosing extends Pick<Give, 'courses' | 'setCourses' | 'due' | 'busy'> {
  /** How many people are to get them. */
  who: number;
}
type Found = ReturnType<typeof useCourses>;
type ListProps = Choosing & { found: Found };

function Ticks({ found, courses, setCourses, busy, who }: ListProps): JSX.Element[] {
  const hasDraft = [...courses.values()].some(({ published }) => !published);
  const isFull = hasDraft || courses.size >= mostCourses(who);
  const others = (id: string) => [...courses].filter(([other]) => other !== id);
  return found.courses.map((course) => {
    const { id, published } = course;
    const fits = !isFull && (published || courses.size === 0);
    return (
      <li key={id}>
        <Checkbox
          row
          label={courseLabel(course)}
          checked={courses.has(id)}
          disabled={busy || (!fits && !courses.has(id))}
          onChange={(on) => setCourses(new Map(on ? [...others(id), [id, course]] : others(id)))}
        />
      </li>
    );
  });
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
function Status({ found, courses, setCourses, who }: ListProps): JSX.Element {
  return (
    <>
      <S.Bar>
        <S.Text role="status">
          {found.state === 'loading' ? C.loading : chosenCourses(courses.size, mostCourses(who))}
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

/** One due date for all, and the courses to tick, across as many searches as it takes. */
export function ChooseCourses(props: Choosing): JSX.Element {
  const found = useCourses();
  return (
    <S.Stack>
      <S.Text>{ruleText(props.who)}</S.Text>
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
