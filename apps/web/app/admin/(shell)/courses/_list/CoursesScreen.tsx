'use client';

import { BookIcon, Breadcrumbs, Button, EmptyState, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type JSX, type RefObject } from 'react';
import { PastEnd } from '../../../_list/PastEnd';
import { ActionLink, Card, PageStack, ShellLink } from '../../../_ui/parts';
import { countText, LIST_COPY, NEW_COURSE, OWN_COPY } from '../_copy/courses';
import { DELETE_COPY } from '../_copy/delete';
import { LIBRARY_PATH } from '../_library/library-state';
import { AREAS, type Area, type AreaName } from './areas';
import { CourseGrid } from './CourseGrid';
import { CourseSections } from './CourseSections';
import { CourseTable } from './CourseTable';
import { CoursesProblem } from './CoursesProblem';
import { CourseToolbar } from './CourseToolbar';
import { ADD_PATH, clearedHref, filterKey, hasFilters, listHref } from './list-state';
import type { ListView } from './load';
import { useListNavigation } from './navigation';
import { Pager } from './Pager';
import * as S from './styles';
import { useCardText, type TextOf } from './useCardText';

type CoursesView = Extract<ListView, { kind: 'courses' }>;

function Empty({ view, area }: { view: CoursesView; area: Area }): JSX.Element {
  if (view.state.after !== null) {
    const start = listHref({ ...view.state, after: null }, area.base);
    return (
      <Card>
        <PastEnd icon={<BookIcon />} href={start} />
      </Card>
    );
  }
  const filtered = hasFilters(view.state);
  return (
    <Card>
      <EmptyState
        icon={<BookIcon />}
        title={filtered ? LIST_COPY.noMatchTitle : area.empty.title}
        body={filtered ? LIST_COPY.noMatchBody : area.empty.body}
        action={
          filtered ? (
            <ActionLink href={clearedHref(view.state, area.base)}>{LIST_COPY.clear}</ActionLink>
          ) : undefined
        }
      />
    </Card>
  );
}

/** Moves focus to the courses after a page change, so a keyboard user is not left behind. */
function useFocusAfterPaging(after: string | null) {
  const courses = useRef<HTMLElement>(null);
  const paged = useRef(false);
  useEffect(() => {
    if (paged.current) {
      courses.current?.focus();
      paged.current = false;
    }
  }, [after]);
  return { courses, paged };
}

interface CoursesProps {
  view: CoursesView;
  busy: boolean;
  hrefOf: Area['hrefOf'];
  textOf: TextOf;
  at: RefObject<HTMLElement | null>;
}

function Courses({ view, busy, hrefOf, textOf, at }: CoursesProps): JSX.Element {
  const shared = { courses: view.courses, busy, hrefOf };
  return view.state.look === 'list' ? (
    <CourseTable ref={at as RefObject<HTMLDivElement>} {...shared} />
  ) : (
    <CourseGrid ref={at as RefObject<HTMLUListElement>} {...shared} textOf={textOf} />
  );
}

interface PagesProps {
  view: CoursesView;
  base: string;
  pending: boolean;
  onPage: (after: string | null) => void;
}

function Pages({ view, base, pending, onPage }: PagesProps): JSX.Element {
  return (
    <Pager
      label={LIST_COPY.pages}
      count={view.courses.length === 0 ? '' : countText(view.courses.length)}
      filters={filterKey(view.state, base)}
      after={view.state.after}
      next={view.next}
      pending={pending}
      onPage={onPage}
    />
  );
}

interface CourseListProps {
  view: CoursesView;
  area: Area;
  refusedSearch: boolean;
  deleted: boolean;
}

/**
 * The address dropped a refused value or a stale page, or says what was just done: shows the
 * address of the list itself.
 */
function useUsedAddress({ recovered, state }: CoursesView, wrong: boolean, base: string): void {
  useEffect(() => {
    if (recovered || wrong) {
      window.history.replaceState(null, '', listHref(state, base));
    }
  }, [recovered, wrong, state, base]);
}

interface ListNoticesProps {
  recovered: boolean;
  refusedSearch: boolean;
  deleted: boolean;
}

/** What was just done, and why the list is not the one the address asked for. */
function ListNotices({ recovered, refusedSearch, deleted }: ListNoticesProps): JSX.Element {
  return (
    <>
      {deleted ? (
        <Notice tone="info" role="status">
          {DELETE_COPY.done}
        </Notice>
      ) : null}
      {recovered ? <Notice tone="info">{LIST_COPY.recovered}</Notice> : null}
      {refusedSearch ? <Notice tone="warning">{LIST_COPY.refusedSearch}</Notice> : null}
    </>
  );
}

function CourseList({ view, area, refusedSearch, deleted }: CourseListProps): JSX.Element {
  const { base, hrefOf } = area;
  const { pending, go } = useListNavigation(view.state, base);
  const textOf = useCardText(view);
  const { courses, paged } = useFocusAfterPaging(view.state.after);
  useUsedAddress(view, refusedSearch || deleted, base);
  const onPage = (after: string | null) => {
    paged.current = true;
    go((asked) => ({ ...asked, after }), 'push');
  };
  return (
    <S.ListStack>
      <CourseToolbar
        state={view.state}
        go={go}
        categories={view.categories}
        hasTypes={area.hasTypes}
      />
      <ListNotices recovered={view.recovered} {...{ refusedSearch, deleted }} />
      {view.sections ? (
        <CourseSections
          sections={view.sections}
          state={view.state}
          base={base}
          busy={pending}
          {...{ hrefOf, textOf }}
        />
      ) : (
        <>
          {view.courses.length === 0 ? (
            <Empty view={view} area={area} />
          ) : (
            <Courses view={view} busy={pending} at={courses} {...{ hrefOf, textOf }} />
          )}
          <Pages view={view} base={base} pending={pending} onPage={onPage} />
        </>
      )}
    </S.ListStack>
  );
}

function NewCourse(): JSX.Element {
  const router = useRouter();
  return <Button onClick={() => router.push(ADD_PATH)}>{NEW_COURSE}</Button>;
}

const OWN_TRAIL = [{ label: OWN_COPY.library, href: LIBRARY_PATH }, { label: OWN_COPY.title }];

export interface CoursesScreenProps {
  view: ListView;
  area?: AreaName;
  refusedSearch?: boolean;
  /** The course the person came from was just deleted. */
  deleted?: boolean;
}

/** The courses page: its heading and the way to add one, then the list or why there is none. */
export function CoursesScreen({
  view,
  area: name = 'library',
  refusedSearch = false,
  deleted = false,
}: CoursesScreenProps): JSX.Element {
  const area = AREAS[name];
  return (
    <PageStack>
      <PageHeader
        breadcrumbs={
          name === 'own' ? <Breadcrumbs items={OWN_TRAIL} linkComponent={ShellLink} /> : undefined
        }
        title={area.title}
        description={area.intro}
        actions={area.canAdd ? <NewCourse /> : undefined}
      />
      {view.kind === 'problem' ? (
        <CoursesProblem problem={view.problem} base={area.base} />
      ) : (
        <CourseList {...{ view, area, refusedSearch, deleted }} />
      )}
    </PageStack>
  );
}
