import { act, cleanup, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { assessmentSkills } from '../../_form/assessment-skills';
import { EditAssessmentDialog } from '../../_library/change/EditAssessmentDialog';
import { EditItemDialog } from '../../_library/change/EditItemDialog';
import { changeItemAction } from '../../_library/change/actions';
import { changesOf, itemValuesOf } from '../../_library/change/item-values';
import { lessonToolsAction } from '../../_tool/tools-action';
import { LessonFields } from '../_add/LessonFields';
import { useAddForm } from '../_add/useAddForm';
import { useAddTool } from '../_add/useAddTool';
import { emptyModule, type DraftItem } from '../draft';
import { ItemDialog } from '../ItemDialog';
import { ToolItemDialog } from '../ToolItemDialog';

const writing = { id: crypto.randomUUID(), name: 'Writing' };
const editing = { id: crypto.randomUUID(), name: 'Editing' };
const toolId = crypto.randomUUID();
const url = 'https://test.example.org/';
const link = { kind: 'link', url, completionRule: 'on_confirm' } as const;
const assessment = { ...link, activity: 'assessment' as const, skillIds: [writing.id] };
const tool = { kind: 'lti' as const, toolId, url };
const toolAssessment = { ...tool, activity: 'assessment' as const, skillIds: [writing.id] };
const item = { title: 'Test', description: null, content: assessment };
const picker = /^Skills it checks/;
const button = (name: string | RegExp) => screen.getByRole('button', { name });

vi.mock('../../_library/change/actions', () => ({ changeItemAction: vi.fn() }));
vi.mock('../../_form/assessment-skills', () => ({
  assessmentSkills: vi.fn(async () => [writing, editing]),
}));
vi.mock('../../_tool/tools-action', () => ({
  lessonToolsAction: vi.fn(async () => ({ kind: 'list', tools: [{ id: toolId, name: 'Check' }] })),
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

it('does not offer skills when adding an assessment by link', () => {
  function AddAssessment() {
    const form = useAddForm({ draft: [], start: 'assessment', into: 'Module', onSave: vi.fn() });
    return <LessonFields form={form} into={null} />;
  }
  renderInTheme(<AddAssessment />);
  expect(screen.queryByText('Skills it checks')).toBeNull();
  expect(assessmentSkills).not.toHaveBeenCalled();
});

it('keeps saved skills without offering them when editing a linked lesson', async () => {
  const save = edit(assessment);
  expect(screen.queryByText('Skills it checks')).toBeNull();
  expect(assessmentSkills).not.toHaveBeenCalled();
  await userEvent.click(button('Save'));
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ content: assessment }),
    expect.anything(),
  );
});

it('keeps hidden skills when changing a library link', async () => {
  const user = userEvent.setup();
  const opened = { ...item, id: crypto.randomUUID(), updatedAt: new Date().toISOString() };
  vi.mocked(changeItemAction).mockResolvedValueOnce({ kind: 'changed', title: item.title });
  renderInTheme(<EditItemDialog item={opened} onSaved={vi.fn()} onClose={vi.fn()} />);
  expect(screen.queryByText('Skills it checks')).toBeNull();
  expect(assessmentSkills).not.toHaveBeenCalled();
  await user.type(screen.getByDisplayValue(url), 'new');
  await user.click(button('Save'));
  expect(changeItemAction).toHaveBeenCalledWith(opened.id, {
    seenUpdatedAt: opened.updatedAt,
    content: { ...assessment, url: url + 'new' },
  });
});

it('keeps only the tool when adding another lesson after an assessment', () => {
  const form = { isFresh: false, wentIn: vi.fn() };
  const onSave = vi.fn();
  const { result } = renderHook(() => useAddTool({ draft: [], form, isWanted: false, onSave }));
  const values = { toolId, title: 'Quiz', url, assessment: true, skillIds: [writing.id] };
  act(() => result.current.set(values));
  act(() => result.current.submit());
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ content: toolAssessment }));
  expect(result.current.values).toMatchObject({ toolId, assessment: false, skillIds: [] });
});

it('disables assessment settings and skill changes while outside tools are off', async () => {
  const tools = [{ id: toolId, name: 'Check' }];
  vi.mocked(lessonToolsAction).mockResolvedValueOnce({ kind: 'list', tools, isOff: true });
  edit(toolAssessment);
  const remove = await screen.findByRole('button', { name: 'Remove Writing' });
  const toggle = screen.getByRole('switch', { name: 'Assessment' });
  for (const control of [toggle, button(picker), remove]) {
    expect(control.matches(':disabled')).toBe(true);
  }
});

it('adds and removes tool skills with the keyboard and saves the assessment', async () => {
  const user = userEvent.setup();
  const save = edit(toolAssessment);
  const remove = await screen.findByRole('button', { name: 'Remove Writing' });
  expect(screen.getByText("A score this tool sends sets the learner's level.")).toBeTruthy();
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
    expect.objectContaining({ content: { ...toolAssessment, skillIds: [editing.id] } }),
    expect.anything(),
  );
});

it('shows the picker only when the tool is an assessment', async () => {
  const user = userEvent.setup();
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
  const card = {
    id: crypto.randomUUID(),
    kind: tool.kind,
    title: 'Editing',
    description: null,
    thumbnailUrl: null,
    usedInCourses: 0,
    updatedAt: new Date().toISOString(),
    assessment: toolAssessment,
  };
  vi.mocked(changeItemAction).mockResolvedValueOnce({ kind: 'changed', title: card.title });
  renderInTheme(<EditAssessmentDialog item={card} saved={vi.fn()} close={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: 'Remove Writing' }));
  expect(screen.getByText("A score this tool sends sets the learner's level.")).toBeTruthy();
  await user.click(button('Save'));
  expect(changeItemAction).toHaveBeenCalledWith(card.id, {
    seenUpdatedAt: card.updatedAt,
    content: { ...toolAssessment, skillIds: [] },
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
