'use client';

import type { AskedCourses } from '@open-lms/contracts';
import { Button, EmptyState } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { Suspense, useEffect, useState, type JSX, type ReactNode } from 'react';
import { coursePath } from '../(shell)/courses/_course/model';
import { reportPath } from '../(shell)/courses/_list/areas';
import { Asked } from '../(shell)/courses/_joining/Asked';
import { CourseGrid } from '../(shell)/courses/_list/CourseGrid';
import type { HomeCourse } from '../(shell)/courses/_list/load';
import { useTakesPackages } from '../(shell)/courses/_package/PackagesStatus';
import type { ActivityResult } from './activity';
import { ActivityList } from './ActivityList';
import { AdminIcon } from './AdminIcon';
import { greetingFor, HOME_COPY, leadFor } from './home-copy';
import { homeCardText } from './home-courses';
import { HomeBanner } from './HomeBanner';
import { RowsCard, Section, SectionHead, SectionTitle, SeeAll } from './home-styles';
import { Card, PageStack } from './parts';
import { SetupNotice, type HomeSetup } from './SetupNotice';
import { useShellMenu } from './shell-menu';

const COURSES_KEY = 'courses';
const ANALYTICS_KEY = 'analytics';
const SETTINGS_KEY = 'settings';
const AUDIT_KEY = 'audit';

// The server does not know the person's clock, so the date and greeting are drawn once mounted.
function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  return now;
}

function HomeSection(props: {
  title: string;
  link: { label: string; href: string; ariaLabel?: string };
  boxed?: boolean;
  children: ReactNode;
}): JSX.Element {
  const { title, link, boxed = false, children } = props;
  const head = (
    <SectionHead>
      <SectionTitle>{title}</SectionTitle>
      <SeeAll href={link.href} aria-label={link.ariaLabel}>
        {link.label}
      </SeeAll>
    </SectionHead>
  );
  return (
    <Section aria-label={title}>
      {head}
      {boxed ? <RowsCard>{children}</RowsCard> : children}
    </Section>
  );
}

const RESULTS = {
  title: HOME_COPY.results,
  empty: () => HOME_COPY.resultsEmptyBody,
  failed: HOME_COPY.resultsFailedBody,
  hrefOf: reportPath,
};

/** The first few courses: to manage them, or to read how people are doing in them. */
const LISTS = {
  courses: {
    title: HOME_COPY.courses,
    empty: HOME_COPY.coursesEmptyBody,
    failed: HOME_COPY.coursesFailedBody,
    hrefOf: ({ id }: HomeCourse): string => coursePath(id),
  },
  results: RESULTS,
  teamResults: { ...RESULTS, empty: () => HOME_COPY.teamResultsEmptyBody },
} as const;

function Courses(props: {
  list: keyof typeof LISTS;
  path: string;
  courses: readonly HomeCourse[] | null;
}): JSX.Element {
  const { path, courses } = props;
  const takesPackages = useTakesPackages();
  const { title, empty, failed, hrefOf } = LISTS[props.list];
  return (
    <HomeSection title={title} link={{ label: HOME_COPY.seeAll, href: path }}>
      {courses === null || courses.length === 0 ? (
        <Card>
          <EmptyState
            icon={<AdminIcon name="book" />}
            title={courses ? HOME_COPY.coursesEmptyTitle : HOME_COPY.coursesFailedTitle}
            body={courses ? empty(takesPackages) : failed}
          />
        </Card>
      ) : (
        <CourseGrid courses={courses} oneRow busy={false} hrefOf={hrefOf} textOf={homeCardText} />
      )}
    </HomeSection>
  );
}

/** The newest changes, for a person who may read the audit log. */
export interface AuditActivity {
  path: string;
  result: Promise<ActivityResult>;
}

function Changes({ audit, now }: { audit: AuditActivity; now: Date | null }): JSX.Element {
  return (
    <HomeSection
      boxed
      title={HOME_COPY.activity}
      link={{ label: HOME_COPY.seeAll, href: audit.path, ariaLabel: HOME_COPY.allActivity }}
    >
      <ActivityList result={audit.result} now={now} />
    </HomeSection>
  );
}

export interface HomeProps {
  name: string;
  setup?: HomeSetup | null;
  /** The courses people ask for, for a person who may say yes. */
  asked?: Promise<AskedCourses | null> | null;
  /** The address of the learner pages, for a person who invites people or makes courses. */
  learnersLink?: string | null;
  /** The same address as a code, for a phone. */
  phoneCode?: ReactNode;
  /** Where Courses lives, when the person may open it. */
  coursesPath: string | null;
  /** The first few courses; null when they could not be read, undefined when the person may not see them. */
  courses: readonly HomeCourse[] | null | undefined;
  /** The results are those of the teams this person manages, not of everyone. */
  ofTeams?: boolean;
  /** Where Analytics lives, when the person may open it. */
  analyticsPath: string | null;
  audit: AuditActivity | null;
  now: Date | null;
  photo?: string | null;
  canChangePhoto?: boolean;
}

/** The person's courses or, for who manages none, their results; nothing for who may see neither. */
function CourseSection(
  props: Pick<HomeProps, 'coursesPath' | 'analyticsPath' | 'courses' | 'ofTeams'>,
): JSX.Element | null {
  const { coursesPath, analyticsPath, courses } = props;
  const path = coursesPath ?? (analyticsPath && `${analyticsPath}?show=courses`);
  if (path === null || courses === undefined) {
    return null;
  }
  const results = props.ofTeams ? 'teamResults' : 'results';
  return <Courses list={coursesPath ? 'courses' : results} path={path} courses={courses} />;
}

function NewCourse({ coursesPath }: { coursesPath: string }): JSX.Element {
  const router = useRouter();
  return (
    <Button onClick={(): void => router.push(`${coursesPath}/new`)}>{HOME_COPY.newCourse}</Button>
  );
}

/** The admin home: a greeting, the person's courses or their results and, for who may read the log, the latest changes. */
export function Home(props: HomeProps): JSX.Element {
  const { name, coursesPath, courses, analyticsPath, audit, now } = props;
  const greeting = now ? greetingFor(name, now.getHours()) : '\u00a0';
  return (
    <PageStack>
      <HomeBanner
        title={greeting}
        lead={leadFor(coursesPath !== null, analyticsPath !== null)}
        action={coursesPath ? <NewCourse coursesPath={coursesPath} /> : null}
        learnersLink={props.learnersLink}
        phoneCode={props.phoneCode}
        photo={props.photo}
        canChange={props.canChangePhoto}
      />
      {props.setup ? (
        <Suspense fallback={null}>
          <SetupNotice {...props.setup} />
        </Suspense>
      ) : null}
      <Asked asked={props.asked ?? null} />
      <CourseSection {...{ coursesPath, analyticsPath, courses }} ofTeams={props.ofTeams} />
      {audit ? <Changes audit={audit} now={now} /> : null}
    </PageStack>
  );
}

/** Home inside the shell: what it offers follows the entries the shell's menu shows. */
export function HomeInShell(props: {
  name: string;
  setup?: HomeProps['setup'];
  asked?: HomeProps['asked'];
  learnersLink?: HomeProps['learnersLink'];
  phoneCode?: ReactNode;
  courses: HomeProps['courses'];
  ofTeams?: boolean;
  activity: Promise<ActivityResult> | null;
  photo?: HomeProps['photo'];
  canChangePhoto?: boolean;
}): JSX.Element {
  const { name, courses, activity } = props;
  const entries = useShellMenu();
  const pathOf = (key: string): string | null =>
    entries.find((entry) => entry.key === key)?.path ?? null;
  const pages = entries.find((entry) => entry.key === SETTINGS_KEY)?.pages;
  const auditPath = pages?.find((page) => page.key === AUDIT_KEY)?.path;
  return (
    <Home
      name={name}
      setup={props.setup}
      asked={props.asked}
      learnersLink={props.learnersLink}
      phoneCode={props.phoneCode}
      coursesPath={pathOf(COURSES_KEY)}
      courses={courses}
      ofTeams={props.ofTeams}
      analyticsPath={pathOf(ANALYTICS_KEY)}
      audit={activity && auditPath ? { path: auditPath, result: activity } : null}
      now={useNow()}
      photo={props.photo}
      canChangePhoto={props.canChangePhoto}
    />
  );
}
