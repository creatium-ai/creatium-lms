import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ComponentProps, JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seriousAxeViolations } from '../../../../test/axe';
import { renderMaker } from '../../../../test/render';
import { ConfirmDialog } from '../../ConfirmDialog';
import { Menu } from '../Menu';
import type { MenuEntry } from '../Menu.types';

const onSelect = vi.fn();
const ITEMS: readonly MenuEntry[] = [
  { id: 'account', label: 'Your account', href: '/account', onSelect },
  { id: 'gone', label: 'Gone', href: '/gone', disabled: true },
  { id: 'out', label: 'Sign out' },
];
const RouterLink = (props: ComponentProps<'a'>): JSX.Element => <a data-router-link {...props} />;

const trigger = () => screen.getByRole('button', { name: 'Account' });
const item = (name: string) => screen.getByRole('menuitem', { name });

// A test loads no page: what is followed is noted instead.
const followed = vi.fn();
const note = (event: MouseEvent): void => {
  const link = (event.target as Element).closest('a');
  if (link && !event.defaultPrevented) {
    followed(link.getAttribute('href'));
  }
  event.preventDefault();
};
beforeEach(() => window.addEventListener('click', note));
afterEach(() => {
  window.removeEventListener('click', note);
  vi.clearAllMocks();
});

async function open(props: Partial<ComponentProps<typeof Menu>> = {}): Promise<void> {
  renderMaker(<Menu label="Account" items={ITEMS} {...props} />);
  await userEvent.click(trigger());
}

/** A page that holds its links back and asks first. */
function Holding(): JSX.Element {
  const [asks, setAsks] = useState(false);
  return (
    <>
      <div
        ref={(node) => {
          const hold = (event: MouseEvent): void => {
            if ((event.target as Element).closest('a')) {
              event.preventDefault();
              event.stopPropagation();
              setAsks(true);
            }
          };
          node?.ownerDocument.addEventListener('click', hold, true);
          return () => document.removeEventListener('click', hold, true);
        }}
      />
      <Menu label="Account" items={ITEMS} />
      <ConfirmDialog
        open={asks}
        title="Leave?"
        message="Your work is not saved."
        confirmLabel="Leave"
        cancelLabel="Stay"
        onClose={() => setAsks(false)}
        onConfirm={() => undefined}
      />
    </>
  );
}

describe('a menu item with an href', () => {
  it('is a real link through `linkComponent`, and the others stay buttons', async () => {
    await open({ linkComponent: RouterLink });
    expect(item('Your account')).toHaveAttribute('href', '/account');
    expect(item('Your account')).toHaveAttribute('data-router-link');
    expect(item('Your account')).not.toHaveAttribute('type');
    for (const name of ['Gone', 'Sign out']) {
      expect(item(name).tagName).toBe('BUTTON');
      expect(item(name)).not.toHaveAttribute('href');
    }
    expect(await seriousAxeViolations(document.body)).toEqual([]);
  });

  it('looks like the other items', async () => {
    await open();
    const [link, button] = [item('Your account'), item('Sign out')].map((row) => {
      const { color, height, padding, font, textDecoration } = getComputedStyle(row);
      return { color, height, padding, font, textDecoration };
    });
    expect(link).toEqual(button);
  });

  it.each(['{Enter}', ' '])('is followed by the key "%s", and closes the menu', async (key) => {
    await open();
    await userEvent.keyboard(key);
    expect(followed.mock.calls).toEqual([['/account']]);
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('leaves a click for a new tab to the browser', async () => {
    await open();
    fireEvent.click(item('Your account'), { ctrlKey: true });
    expect(followed).toHaveBeenCalledWith('/account');
  });

  it('gives way to a question that holds the link back, and gets the focus back', async () => {
    renderMaker(<Holding />);
    await userEvent.click(trigger());
    await userEvent.click(item('Your account'));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(followed).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(trigger()).toHaveFocus();
  });
});
