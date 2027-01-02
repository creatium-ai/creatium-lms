'use client';

import { BookIcon, EmptyState, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, type JSX, type ReactNode, type RefObject } from 'react';
import { OwnPills } from '../_library/OwnPills';
import { NumberedPager } from '../../../_list/NumberedPager';
import { firstPage } from '../../../_list/page-numbers';
import { usePaging, type Paging } from '../../../_list/paging';
import { PastEnd } from '../../../_list/PastEnd';
import { ActionLink, Card, PageStack } from '../../../_ui/parts';
import { Renaming } from '../_category/Renaming';
import { useRenaming } from '../_category/useRenaming';
import { countText, LIST_COPY } from '../_copy/courses';
import { deletedHref } from '../_deleted/deleted-state';
import { AREAS, type Area, type AreaName } from './areas';
import { CourseGrid } from './CourseGrid';
import { CourseSections } from './CourseSections';
import { CourseTable } from './CourseTable';
import { CoursesProblem } from './CoursesProblem';
import { CourseToolbar } from './CourseToolbar';
import { HeadActions } from './HeadActions';
import {
  assignCategoryPath,
  clearedHref,
  hasFilters,
  listHref,
  OWN_PATH,
  type ListState,
} from './list-state';
import { ListNotices } from './ListNotices';
import type { ListView } from './load';
import { useListNavigation } from './navigation';
import * as S from './styles';
import { useCardText, type TextOf } from './useCardText';

type CoursesView = Extract<ListView, { kind: 'courses' }>;

function Empty({ view, area }: { view: CoursesView; area: Area }): JSX.Element {
  if (view.state.after !== null) {
    const start = listHref(firstPage(view.state), area.base);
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

interface CoursePageProps {
  view: CoursesView;
  area: Area;
  paging: Paging<ListState>;
  show: Pick<CoursesProps, 'busy' | 'hrefOf' | 'textOf'>;
}

/** One page of courses with the way to the others, or why there are none on it. */
function CoursePage({ view, area, paging, show }: CoursePageProps): JSX.Element {
  const { courses, state, next, total } = view;
  if (courses.length === 0) {
    return <Empty view={view} area={area} />;
  }
  return (
    <>
      <Courses view={view} at={paging.results} {...show} />
      <NumberedPager
        label={LIST_COPY.pages}
        countText={countText(courses.length)}
        trail={`lms_trail:${area.base}`}
        hrefOf={(asked) => listHref(asked, area.base)}
        rows={courses.length}
        pending={show.busy}
        {...{ state, next, total, paging }}
      />
    </>
  );
}

interface CourseListProps {
  view: CoursesView;
  area: Area;
  refusedSearch: boolean;
  deleted: boolean;
  mayAssign: boolean;
  lead: ReactNode;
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

function CourseList(props: CourseListProps): JSX.Element {
  const { view, area, refusedSearch, deleted, mayAssign, lead } = props;
  const { base } = area;
  const router = useRouter();
  const { pending, go } = useListNavigation(view.state, base);
  const show = { hrefOf: area.hrefOf, textOf: useCardText(view), busy: pending };
  const paging = usePaging(view, go, pending);
  const renaming = useRenaming();
  useUsedAddress(view, refusedSearch || deleted, base);
  return (
    <S.ListStack>
      <CourseToolbar
        state={view.state}
        go={paging.change}
        categories={view.categories}
        hasTypes={area.hasTypes}
        onDeleted={
          area.leadsToDeleted
            ? () => router.push(deletedHref({ q: view.state.q, after: null }))
            : undefined
        }
        lead={lead}
      />
      <ListNotices recovered={view.recovered} {...{ refusedSearch, deleted }} />
      <Renaming renaming={renaming} />
      {view.sections ? (
        <CourseSections
          {...show}
          sections={view.sections}
          state={view.state}
          base={base}
          onRename={renaming.ask}
          onAssign={mayAssign ? (name) => router.push(assignCategoryPath(name)) : undefined}
        />
      ) : (
        <CoursePage {...{ view, area, paging, show }} />
      )}
    </S.ListStack>
  );
}

export interface CoursesScreenProps {
  view: ListView;
  area?: AreaName;
  refusedSearch?: boolean;
  /** The course the person came from was just deleted. */
  deleted?: boolean;
  /** The person may assign courses, so the way to assign many is shown. */
  mayAssign?: boolean;
  /** Stands beside the heading in place of the way to add a course. */
  actions?: ReactNode;
  /** What was just done here. */
  said?: ReactNode;
  /** On Own, the library has reusable packages to filter by. */
  hasPackageItems?: boolean;
}

/** The courses page: its heading and the way to add one, then the list or why there is none. */
export function CoursesScreen({
  view,
  area: name = 'library',
  refusedSearch = false,
  deleted = false,
  mayAssign = false,
  actions,
  said,
  hasPackageItems,
}: CoursesScreenProps): JSX.Element {
  const area = AREAS[name];
  const lead =
    area.base === OWN_PATH ? <OwnPills q={view.state.q} hasPackageItems={hasPackageItems} /> : null;
  return (
    <PageStack>
      <PageHeader
        title={area.title}
        description={area.intro}
        actions={actions ?? (area.canAdd ? <HeadActions mayAssign={mayAssign} /> : undefined)}
      />
      {said}
      {view.kind === 'problem' ? (
        <CoursesProblem problem={view.problem} base={area.base} />
      ) : (
        <CourseList {...{ view, area, refusedSearch, deleted, mayAssign, lead }} />
      )}
    </PageStack>
  );
}
