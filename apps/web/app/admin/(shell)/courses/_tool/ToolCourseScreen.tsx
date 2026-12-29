'use client';

import { Breadcrumbs, EmptyState, ExpandIcon, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink, Card, ShellLink } from '../../../_ui/parts';
import { EMPTY_FORM } from '../_form/course-form';
import { Page } from '../_form/styles';
import { CoursesProblem } from '../_list/CoursesProblem';
import { LIBRARY_PATH } from '../_library/library-state';
import type { ToolChoice, ToolChoicesView } from './load';
import { TOOL_COPY as C } from './tool-copy';
import { ToolCourseForm } from './ToolCourseForm';
import { ToolsOff } from './ToolsOff';

export interface ToolCourseScreenProps {
  view: ToolChoicesView;
  /** The tool the page was opened for, as the address has it. */
  asked: string | null;
  categories?: readonly string[];
}

const TRAIL = [{ label: C.library, href: LIBRARY_PATH }, { label: C.title }];

function chosenOf(tools: readonly ToolChoice[], asked: string | null): string | null {
  if (asked !== null) {
    return tools.find(({ id }) => id === asked)?.id ?? null;
  }
  const [only, ...others] = tools;
  return others.length === 0 ? (only?.id ?? null) : null;
}

type FormProps = Omit<ToolCourseScreenProps, 'view'> & { tools: readonly ToolChoice[] };

function CourseOfTool({ tools, asked, categories }: FormProps): JSX.Element {
  const chosen = chosenOf(tools, asked);
  return (
    <ToolCourseForm
      tools={tools}
      chosen={chosen}
      isGone={asked !== null && chosen === null}
      initial={EMPTY_FORM}
      categories={categories}
      cancelHref={LIBRARY_PATH}
    />
  );
}

function Body({ view, ...form }: ToolCourseScreenProps): JSX.Element {
  if (view.kind === 'problem') {
    return <CoursesProblem problem={view.problem} />;
  }
  const back = <ActionLink href={LIBRARY_PATH}>{C.back}</ActionLink>;
  if (view.isOff) {
    return (
      <Card>
        <ToolsOff action={back} />
      </Card>
    );
  }
  if (view.tools.length > 0) {
    return <CourseOfTool {...form} tools={view.tools} />;
  }
  return (
    <Card>
      <EmptyState icon={<ExpandIcon />} title={C.noneTitle} body={C.noneBody} action={back} />
    </Card>
  );
}

/** Adds what is in an outside tool, as a course by itself. It is saved as a draft and published from there. */
export function ToolCourseScreen(props: ToolCourseScreenProps): JSX.Element {
  return (
    <Page>
      <PageHeader
        title={C.title}
        description={C.lead}
        breadcrumbs={<Breadcrumbs items={TRAIL} linkComponent={ShellLink} />}
      />
      <Body {...props} />
    </Page>
  );
}
