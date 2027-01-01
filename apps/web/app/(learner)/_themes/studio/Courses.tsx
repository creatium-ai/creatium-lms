'use client';

import { useRef, useState, type ComponentProps, type JSX } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import type { CourseRow } from '../../_courses/course-row';
import { hasNoCourses } from '../../_courses/no-courses';
import type { ShownOffer } from '../../_courses/offers';
import type { Offers } from '../../_courses/use-offers';
import { reopenedIn, type Grouped, type PathDue } from '../../_courses/path-groups';
import { useListed, type MoreOf } from '../../_courses/use-listed';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import { useAdded } from '../_shared/added-courses';
import { ChoiceDoubt } from '../_shared/ChoiceDoubt';
import { CoursesTitle } from '../_shared/JoinCode';
import type { CoursesProps } from '../types';
import { ActiveCourse } from './ActiveCourse';
import { CourseFilter, Empty, type Tab } from './CourseFilter';
import { CourseList } from './CourseList';
import styles from './courses.module.css';
import { MoreCourses, NoCourses } from './parts';
import { PathList } from './PathList';
import ui from './ui.module.css';

interface AssignedProps extends Grouped {
  active: CourseRow | undefined;
  dueOf: (row: CourseRow) => PathDue | undefined;
  onMakeActive: (row: CourseRow) => void;
  offers: readonly ShownOffer[];
  offered: Offers;
  moreOf: (which: MoreOf) => ComponentProps<typeof MoreCourses>;
}

const NOT_ENROLLED = 'not_enrolled';

/** A course just joined stays in place until the learner changes tabs. */
function shownIn(tab: Tab, { groups, singles, active, offers }: AssignedProps) {
  if (tab === NOT_ENROLLED) {
    return { paths: [], rows: [], offers: offers.filter(({ isOld }) => !isOld) };
  }
  const finished = tab === 'finished';
  const others = finished ? singles : [...singles, ...reopenedIn(groups)];
  return {
    paths: groups.filter((group) => group.isDone === finished),
    rows: others.filter(
      (row) => (row.state === 'completed') === finished && (finished || row !== active),
    ),
    offers: offers.filter(({ row }) => row !== null && (row.state === 'completed') === finished),
  };
}

function useTab({ groups, singles, offered }: AssignedProps) {
  const [picked, setTab] = useState<Tab>(
    groups.length + singles.length === 0 ? NOT_ENROLLED : 'to_do',
  );
  // Read again, the page can have none to offer any more, and then this choice is gone.
  const tab = picked === NOT_ENROLLED && !offered.any ? 'to_do' : picked;
  return [tab, setTab] as const;
}

/** What is to do or what is finished: the learning paths first, then the other courses. */
function Assigned(props: AssignedProps): JSX.Element {
  const { active, dueOf, onMakeActive, offered } = props;
  const [tab, setTab] = useTab(props);
  const more = props.moreOf(tab === NOT_ENROLLED ? 'offers' : 'own');
  const { paths, rows, offers } = shownIn(tab, props);
  const others = rows.length + offers.length;
  const change = (next: Tab): void => {
    if (next !== tab) {
      offered.settle();
    }
    setTab(next);
  };
  return (
    <>
      <div className={styles.head}>
        <h2 id="assigned">{tab === NOT_ENROLLED ? 'Courses you can join' : 'Assigned to you'}</h2>
        <CourseFilter tab={tab} hasOffers={offered.any} onChange={change} />
      </div>
      <PathList groups={paths} activeKey={active?.key} onMakeActive={onMakeActive} />
      {paths.length + others === 0 ? (
        <Empty tab={tab} active={active !== undefined} moreToLoad={more.pages.cursor !== null} />
      ) : null}
      {paths.length > 0 && others > 0 ? <h3 className={styles.others}>Other courses</h3> : null}
      {others === 0 ? null : (
        <CourseList {...{ rows, offers, dueOf, onMakeActive }} onEnroll={offered.join} />
      )}
      <MoreCourses {...more} />
    </>
  );
}

/** One active course at the top, the rest below. */
function Listed(props: CoursesProps): JSX.Element {
  const { paths } = props;
  const root = useRef<HTMLDivElement>(null);
  const { pages, active, offered, lists, moreOf, dueOf } = useListed({ ...props, root });
  const added = useAdded(root, pages, offered.pages);
  return (
    <div ref={root} className={styles.listed}>
      <ChoiceDoubt isUnsure={active.isUnsure} className={ui.empty} />
      {active.row === undefined ? null : (
        <ActiveCourse row={active.row} due={dueOf(active.row)} pickedHere={active.pickedHere} />
      )}
      <section aria-labelledby="assigned">
        {paths === null ? (
          <p className={`${ui.empty} ${styles.note}`} role="status">
            Your learning paths could not load. Your courses are all here.
          </p>
        ) : null}
        <Assigned
          {...lists}
          offered={offered}
          active={active.row}
          dueOf={dueOf}
          onMakeActive={active.pick}
          moreOf={moreOf}
        />
      </section>
      {added}
    </div>
  );
}

export function Courses(props: CoursesProps): JSX.Element {
  if (hasNoCourses(props.first, props.offers)) {
    return (
      <>
        <VisuallyHidden as="h1">{MY_COURSES_TITLE}</VisuallyHidden>
        <NoCourses />
      </>
    );
  }
  return (
    <div className={`${ui.pane} ${styles.courses}`}>
      <CoursesTitle title={MY_COURSES_TITLE} className={ui.title} button={ui.button} />
      <Listed {...props} />
    </div>
  );
}
