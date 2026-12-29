import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { assessmentSkills } from '../../_form/assessment-skills';
import { EditAssessmentDialog } from '../../_library/change/EditAssessmentDialog';
import { changeItemAction } from '../../_library/change/actions';
import { changesOf, itemValuesOf } from '../../_library/change/item-values';
import { emptyModule, type DraftItem } from '../draft';
import { ItemDialog } from '../ItemDialog';
import { ToolItemDialog } from '../ToolItemDialog';

const writing = { id: crypto.randomUUID(), name: 'Writing' };
const editing = { id: crypto.randomUUID(), name: 'Editing' };
const toolId = crypto.randomUUID();
const url = 'https://test.example.org/';
const link = { kind: 'link', url, completionRule: 'on_confirm' } as const;
const assessment = { ...link, activity: 'assessment' as const, skillIds: [writing.id] };
const item = { title: 'Test', description: null, content: assessment };
const picker = /^Skills it checks/;
const button = (name: string | RegExp) => screen.getByRole('button', { name });

vi.mock('../../_library/change/actions', () => ({ changeItemAction: vi.fn() }));
vi.mock('../../_form/assessment-skills', () => ({
  assessmentSkills: vi.fn(async () => [writing, editing]),
}));
vi.mock('../../_tool/tools-action', () => ({
  lessonToolsAction: async () => ({ kind: 'list', tools: [{ id: toolId, name: 'Check' }] }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function edit(content: DraftItem['content']) {
  const onSave = vi.fn();
  const Dialog = content.kind === 'lti' ? ToolItemDialog : ItemDialog;
  renderInTheme(
    <Dialog
      module={emptyModule('module')}
      item={{ ...item, id: null, key: 'lesson', started: false, content }}
      onSave={onSave}
      onClose={vi.fn()}
      returnFocus={{ current: null }}
    />,
  );
  return onSave;
}

it('does not ask for skills on a web page', () => {
  edit(link);
  expect(screen.queryByRole('button', { name: picker })).toBeNull();
  expect(assessmentSkills).not.toHaveBeenCalled();
});

it('adds and removes skills with the keyboard and saves the assessment', async () => {
  const user = userEvent.setup();
  const save = edit(assessment);
  const remove = await screen.findByRole('button', { name: 'Remove Writing' });
  expect(
    screen.getByText('Only scores sent directly by an LTI tool update skill levels.'),
  ).toBeTruthy();
  button(picker).focus();
  await user.keyboard('{ArrowDown}');
  expect(screen.queryByRole('option', { name: 'Writing' })).toBeNull();
  await user.keyboard('{Enter}');
  expect(button('Remove Editing')).toBeTruthy();
  remove.focus();
  await user.keyboard('{Enter}');
  expect(document.activeElement).toBe(button(picker));
  await user.click(button('Save'));
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ content: { ...assessment, skillIds: [editing.id] } }),
    expect.anything(),
  );
});

it('shows the picker only when the tool is an assessment', async () => {
  const user = userEvent.setup();
  const tool = { kind: 'lti', toolId, url } as const;
  const save = edit(tool);
  const toggle = await screen.findByRole('switch', { name: 'Assessment' });
  expect(assessmentSkills).not.toHaveBeenCalled();
  toggle.focus();
  await user.keyboard(' ');
  await screen.findByText('Add skill');
  button(picker).focus();
  await user.keyboard('{ArrowDown}{Enter}');
  await user.click(button('Save'));
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({
      content: { ...tool, activity: 'assessment', skillIds: [writing.id] },
    }),
    expect.anything(),
  );
});

it('removes the last skill from a library tool assessment without changing the tool', async () => {
  const user = userEvent.setup();
  const tool = {
    kind: 'lti',
    activity: 'assessment',
    toolId,
    url,
    skillIds: [writing.id],
  } as const;
  const card = {
    id: crypto.randomUUID(),
    kind: tool.kind,
    title: 'Editing',
    description: null,
    thumbnailUrl: null,
    usedInCourses: 0,
    updatedAt: new Date().toISOString(),
    assessment: { ...tool, skillIds: [...tool.skillIds] },
  };
  vi.mocked(changeItemAction).mockResolvedValueOnce({ kind: 'changed', title: card.title });
  renderInTheme(<EditAssessmentDialog item={card} saved={vi.fn()} close={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: 'Remove Writing' }));
  await user.click(button('Save'));
  expect(changeItemAction).toHaveBeenCalledWith(card.id, {
    seenUpdatedAt: card.updatedAt,
    content: { ...tool, skillIds: [] },
  });
});

it('sends skill-only changes in the library and drops them for a plain link', () => {
  const form = itemValuesOf(item);
  expect(changesOf(item, form)).toEqual({ ok: true, body: null });
  expect(changesOf(item, { ...form, skillIds: [editing.id] })).toMatchObject({
    ok: true,
    body: { content: { ...assessment, skillIds: [editing.id] } },
  });
  expect(changesOf(item, { ...form, activity: 'page' })).toEqual({
    ok: true,
    body: { content: link },
  });
});
