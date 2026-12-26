import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { auditExampleSet } from '../../../../test/examples';
import { renderMaker } from '../../../../test/render';
import { Button } from '../../../actions/Button';
import { EmptyState } from '../EmptyState';
import { emptyStateExamples } from '../EmptyState.examples';
import { SearchIcon } from '../../../../icons';

describe('EmptyState', () => {
  it('shows the title and the body line', () => {
    renderMaker(<EmptyState title="No learners yet" body="Invite learners to see them here." />);
    expect(screen.getByText('No learners yet')).toBeInTheDocument();
    expect(screen.getByText('Invite learners to see them here.')).toBeInTheDocument();
  });

  it('omits the body when none is given', () => {
    const { container } = renderMaker(<EmptyState title="Nothing here" />);
    expect(container.querySelector('[data-empty-body]')).toBeNull();
  });

  it('draws the icon in a decorative tile', () => {
    const { container } = renderMaker(<EmptyState title="No matches" icon={<SearchIcon />} />);
    expect(container.querySelector('[data-empty-icon]')).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders the action slot', async () => {
    const onClick = vi.fn();
    renderMaker(
      <EmptyState
        title="No matches"
        action={
          <Button variant="secondary" size="sm" onClick={onClick}>
            Clear filters
          </Button>
        }
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('breaks a very long name, in the title and in the body, and stays inside its card', () => {
    renderMaker(<EmptyState title="Nobody in Donaudampfschiff" body="Not Donaudampfschiff" />);
    for (const text of ['Nobody in Donaudampfschiff', 'Not Donaudampfschiff']) {
      expect(getComputedStyle(screen.getByText(text)).overflowWrap).toBe('anywhere');
    }
  });

  it('can announce itself as a status', () => {
    renderMaker(<EmptyState title="No matches" role="status" />);
    expect(screen.getByRole('status')).toHaveTextContent('No matches');
  });

  it('examples sit in the Data group with no serious axe violations', async () => {
    expect(emptyStateExamples.group).toBe('Data');
    expect(await auditExampleSet(emptyStateExamples)).toEqual([]);
  });
});
