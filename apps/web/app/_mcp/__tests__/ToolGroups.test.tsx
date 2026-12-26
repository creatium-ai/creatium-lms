import { McpToolGroup, type McpGroupTools } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { TOOL_GROUPS } from '../tool-groups.data';
import { ToolGroups, type ToolGroupsProps } from '../ToolGroups';

const LEARNING: McpGroupTools = {
  id: 'learning',
  tools: [{ name: 'get_my_progress', label: 'Your progress', does: 'reads' }],
};
const COURSES: McpGroupTools = {
  id: 'courses',
  tools: [
    { name: 'list_courses', label: 'List courses', does: 'reads' },
    { name: 'create_draft_course', label: 'Create a draft course', does: 'changes' },
  ],
};
const show = (changes: Partial<ToolGroupsProps> = {}) =>
  renderInTheme(<ToolGroups view="own" groups={[LEARNING, COURSES]} {...changes} />);
const opener = (name: string) => screen.getByRole('button', { name });
const toolsOf = (group: string) =>
  within(screen.getByRole('list', { name: group }))
    .getAllByRole('listitem')
    .map((tool) => tool.textContent);

afterEach(cleanup);

describe('the groups of tools an assistant has', () => {
  it('have words for every group the API knows', () => {
    expect(Object.keys(TOOL_GROUPS)).toEqual(McpToolGroup.options);
  });

  it('are listed in the order they came in, each with how many tools it has', () => {
    show();
    const buttons = screen.getAllByRole('button').map((button) => button.textContent);
    expect(buttons).toEqual(['1 tool', '2 tools']);
    expect(opener('1 tool Own learning')).toBeTruthy();
    expect(opener('2 tools Courses')).toBeTruthy();
  });

  it('open to show each tool, and whether it reads or changes something', () => {
    show();
    expect(screen.queryByRole('list', { name: 'Courses' })).toBeNull();
    fireEvent.click(opener('2 tools Courses'));
    expect(opener('2 tools Courses').getAttribute('aria-expanded')).toBe('true');
    expect(toolsOf('Courses')).toEqual(['List coursesReads', 'Create a draft courseChanges']);
    expect(screen.queryByRole('list', { name: 'Own learning' })).toBeNull();
    fireEvent.click(opener('2 tools Courses'));
    expect(screen.queryByRole('list', { name: 'Courses' })).toBeNull();
  });

  it('say on a page of the person what they mean for them, and not who else uses them', () => {
    show();
    expect(
      screen.getByRole('heading', { name: 'What Claude and ChatGPT can do for you' }),
    ).toBeTruthy();
    expect(screen.getByText('About yourself')).toBeTruthy();
    expect(screen.queryByText('Creators and admins')).toBeNull();
  });

  it.each(['own', 'company'] as const)('say that courses are not only one’s own (%s)', (view) => {
    const { [view]: line } = TOOL_GROUPS.courses.line;
    expect(line).toMatch(/other authors['’] drafts/);
    expect(line).not.toMatch(/your courses|drafts only/i);
  });

  it('say for a company who uses them, with a place for something to set beside each', () => {
    show({ view: 'company', control: ({ id }) => <input type="checkbox" aria-label={id} /> });
    expect(screen.getByRole('heading', { name: 'What Claude and ChatGPT can do' })).toBeTruthy();
    expect(screen.getByText('Learners and everyone')).toBeTruthy();
    expect(screen.getByText('Creators and admins')).toBeTruthy();
    expect(screen.getByText(TOOL_GROUPS.courses.line.company)).toBeTruthy();
    const settings = screen.getAllByRole('checkbox').map((one) => one.getAttribute('aria-label'));
    expect(settings).toEqual(['learning', 'courses']);
  });

  it('are replaced by one line where there are none', () => {
    show({ groups: [] });
    expect(screen.getByText(/^Your company has turned off everything/)).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('mark a tool that is off for now', () => {
    show({ isOff: ({ does }) => does === 'changes' });
    fireEvent.click(opener('2 tools Courses'));
    expect(toolsOf('Courses')).toEqual(['List coursesReads', 'Create a draft courseOffChanges']);
  });
});
