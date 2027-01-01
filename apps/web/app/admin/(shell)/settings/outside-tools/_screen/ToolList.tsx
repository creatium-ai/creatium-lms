'use client';

import { Menu } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { toolCoursePath } from '../../../courses/_tool/paths';
import * as Rows from '../../sign-in/_screen/styles';
import { STOPPED } from '../_addon/stop-copy';
import * as C from '../_copy/screen';
import type { OutsideTool } from '../_state/tool';
import { ToolRows } from './styles';

/** What can be asked about one tool of the list. */
export type RowAsk = keyof typeof C.MENU;

export interface ToolListProps {
  tools: readonly OutsideTool[];
  sharesPersonData: boolean;
  /** The person may also make courses. */
  canMakeCourse: boolean;
  /** The server takes add-ons, so one that is there can be updated. */
  takesAddons?: true;
  /** A change is on its way: the rows stay, dimmed. */
  busy: boolean;
  onAsk: (kind: RowAsk, tool: OutsideTool) => void;
}

type ToolRowProps = Pick<
  ToolListProps,
  'sharesPersonData' | 'canMakeCourse' | 'takesAddons' | 'onAsk'
> & {
  tool: OutsideTool;
};

/** One that is stopped cannot be tried out. Only an add-on can be updated or paused. */
function asksOf({ addon }: OutsideTool, takesAddons?: true): RowAsk[] {
  const isShown: Partial<Record<RowAsk, boolean>> = {
    test: !addon?.stopped,
    update: addon !== undefined && takesAddons === true,
    pause: addon !== undefined && !addon.stopped,
    resume: addon?.stopped === 'paused',
  };
  return (Object.keys(C.MENU) as RowAsk[]).filter((kind) => isShown[kind] ?? true);
}

function ToolRow(props: ToolRowProps): JSX.Element {
  const { tool, sharesPersonData, canMakeCourse, takesAddons, onAsk } = props;
  const router = useRouter();
  const people = C.readsPeople(tool, sharesPersonData);
  const makeCourse = {
    id: 'course',
    label: C.MAKE_COURSE,
    onSelect: () => router.push(toolCoursePath(tool.id)),
  };
  const asks = asksOf(tool, takesAddons).map((kind) => ({
    id: kind,
    label: C.MENU[kind],
    danger: kind === 'remove',
    onSelect: () => onAsk(kind, tool),
  }));
  return (
    <Rows.Row>
      <Rows.TokenText>
        <Rows.Name>{tool.name}</Rows.Name>
        <Rows.Facts>
          <span>{new URL(tool.targetLinkUri).host}</span>
          {tool.addon ? <span>{C.addonBy(tool.addon.maker)}</span> : null}
          {tool.addon?.stopped ? <span>{STOPPED[tool.addon.stopped]}</span> : null}
          <span>{C.toldAbout(tool, sharesPersonData)}</span>
          {people ? <span>{people}</span> : null}
        </Rows.Facts>
      </Rows.TokenText>
      <Rows.RowActions>
        <Menu label={C.menuLabel(tool.name)} items={canMakeCourse ? [makeCourse, ...asks] : asks} />
      </Rows.RowActions>
    </Rows.Row>
  );
}

/** The tools by name, each with where it is and what it is told about a learner. */
export function ToolList({ tools, busy, ...row }: ToolListProps): JSX.Element {
  return (
    <ToolRows aria-label={C.LIST_LABEL} aria-busy={busy || undefined}>
      {tools.map((tool) => (
        <ToolRow key={tool.id} tool={tool} {...row} />
      ))}
    </ToolRows>
  );
}
