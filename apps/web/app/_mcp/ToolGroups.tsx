'use client';

import type { McpGroupTools, McpTool, McpToolGroup } from '@open-lms/contracts';
import { ChevronDownIcon, Lozenge, SectionCard } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import { AdminIcon } from '../admin/_ui/AdminIcon';
import {
  countOf,
  NO_GROUPS,
  TOOL_DOES,
  TOOL_GROUPS,
  TOOL_GROUPS_TITLE,
  TOOL_OFF,
  type ToolGroupsView,
} from './tool-groups.data';
import * as S from './ToolGroups.styles';

interface ToolProps {
  tool: McpTool;
  isOff: boolean;
}

function Tool({ tool, isOff }: ToolProps): JSX.Element {
  const { label, tone } = TOOL_DOES[tool.does];
  return (
    <S.Tool>
      <S.ToolName>{tool.label}</S.ToolName>
      {isOff ? <Lozenge>{TOOL_OFF}</Lozenge> : null}
      <Lozenge tone={tone}>{label}</Lozenge>
    </S.Tool>
  );
}

export interface ToolGroupsProps<Group extends McpGroupTools = McpGroupTools> {
  groups: readonly Group[];
  view: ToolGroupsView;
  /** In place of the view's own heading, which names both assistants. */
  title?: string;
  /** What stands at the end of a group's row, such as its switch. */
  control?: (group: Group) => ReactNode;
  /** A tool the group has, that cannot be used for now. */
  isOff?: (tool: McpTool) => boolean;
}

interface WordsProps {
  id: McpToolGroup;
  nameId: string;
  view: ToolGroupsView;
}

function Words({ id, nameId, view }: WordsProps): JSX.Element {
  const { name, who, line } = TOOL_GROUPS[id];
  return (
    <S.Words>
      <S.NameLine>
        <S.Name id={nameId}>{name}</S.Name>
        {view === 'company' ? <S.Who>{who}</S.Who> : null}
      </S.NameLine>
      <S.Line>{line[view]}</S.Line>
    </S.Words>
  );
}

type GroupProps<Group extends McpGroupTools> = Omit<ToolGroupsProps<Group>, 'groups' | 'title'> & {
  group: Group;
};

function ToolGroup<Group extends McpGroupTools>(props: GroupProps<Group>): JSX.Element {
  const { group, view, control, isOff } = props;
  const [open, setOpen] = useState(false);
  const id = useId();
  const [nameId, countId, toolsId] = [`${id}-name`, `${id}-count`, `${id}-tools`];
  return (
    <S.Group>
      <S.Row>
        <S.Tile aria-hidden="true">
          <AdminIcon name={TOOL_GROUPS[group.id].icon} size={22} />
        </S.Tile>
        <S.Main>
          <Words id={group.id} nameId={nameId} view={view} />
          <S.Count
            type="button"
            id={countId}
            // Read alone, "5 tools" would not say of what.
            aria-labelledby={`${countId} ${nameId}`}
            aria-expanded={open}
            aria-controls={toolsId}
            onClick={() => setOpen(!open)}
          >
            {countOf(group.tools)}
            <ChevronDownIcon size={16} />
          </S.Count>
        </S.Main>
        {control?.(group)}
      </S.Row>
      <S.Tools id={toolsId} aria-labelledby={nameId} hidden={!open}>
        {group.tools.map((tool) => (
          <Tool key={tool.name} tool={tool} isOff={isOff?.(tool) ?? false} />
        ))}
      </S.Tools>
    </S.Group>
  );
}

/** What an assistant can do, group by group; each opens to list its tools. */
export function ToolGroups<Group extends McpGroupTools>(
  props: ToolGroupsProps<Group>,
): JSX.Element {
  const { groups, title, ...rest } = props;
  return (
    <SectionCard
      title={title ?? TOOL_GROUPS_TITLE[rest.view]}
      description={groups.length > 0 ? null : NO_GROUPS}
    >
      {groups.length > 0 ? (
        <S.Groups>
          {groups.map((group) => (
            <ToolGroup key={group.id} group={group} {...rest} />
          ))}
        </S.Groups>
      ) : null}
    </SectionCard>
  );
}
