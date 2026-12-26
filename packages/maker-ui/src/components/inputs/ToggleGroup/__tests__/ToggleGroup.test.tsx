import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { auditExampleSet } from '../../../../test/examples';
import { renderMaker } from '../../../../test/render';
import { GridIcon, MenuIcon } from '../../../../icons';
import { ToggleGroup } from '../ToggleGroup';
import { toggleGroupExamples } from '../ToggleGroup.examples';

const OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'admins', label: 'Admins' },
  { value: 'authors', label: 'Authors' },
];
const show = (value = 'all', onChange = vi.fn()) => {
  renderMaker(
    <ToggleGroup aria-label="Role" options={OPTIONS} value={value} onChange={onChange} />,
  );
  return onChange;
};
const option = (name: string) => screen.getByRole('button', { name });

describe('ToggleGroup', () => {
  it('is a named group of buttons', () => {
    show();
    expect(screen.getByRole('group', { name: 'Role' })).toContainElement(option('Admins'));
  });

  it('marks only the chosen option as pressed', () => {
    show('admins');
    expect(
      screen.getAllByRole('button').map((button) => button.getAttribute('aria-pressed')),
    ).toEqual(['false', 'true', 'false']);
  });

  it('reports the option that was pressed', async () => {
    const onChange = show();
    await userEvent.click(option('Authors'));
    expect(onChange.mock.calls).toEqual([['authors']]);
  });

  it('reports nothing for the option already chosen, so one is always chosen', async () => {
    const onChange = show('admins');
    await userEvent.click(option('Admins'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reaches every option with Tab', async () => {
    show();
    await userEvent.tab();
    await userEvent.tab();
    expect(option('Admins')).toHaveFocus();
  });

  it('does not submit a form around it', () => {
    show();
    expect(option('All')).toHaveAttribute('type', 'button');
  });

  it('draws an option with an icon as that icon, still named by its label', async () => {
    const onChange = vi.fn();
    const looks = [
      { value: 'cards', label: 'Cards', icon: <GridIcon /> },
      { value: 'list', label: 'List', icon: <MenuIcon /> },
    ];
    renderMaker(
      <ToggleGroup aria-label="Show as" options={looks} value="cards" onChange={onChange} />,
    );
    const list = option('List');
    expect(list.querySelector('svg')).toHaveAttribute('data-icon', 'menu');
    expect(list).toHaveAttribute('title', 'List');
    expect(getComputedStyle(list).minWidth).toBe('44px');
    expect(screen.getByRole('group')).toHaveAttribute('data-icons');
    await userEvent.click(list);
    expect(onChange).toHaveBeenCalledWith('list');
  });

  it('keeps the words of options without an icon in sight', () => {
    show();
    expect(screen.getByRole('group')).not.toHaveAttribute('data-icons');
    expect(option('All')).not.toHaveAttribute('title');
  });

  it('examples sit in the Inputs group with no serious axe violations', async () => {
    expect(toggleGroupExamples.group).toBe('Inputs');
    expect(await auditExampleSet(toggleGroupExamples)).toEqual([]);
  });
});
