import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seriousAxeViolations } from '../../../../test/axe';
import { declarationsFor } from '../../../../test/rules';
import { renderMaker } from '../../../../test/render';
import { AppShell } from '../AppShell';
import type { ShellLayout, ShellNavGroup } from '../AppShell.types';

const stay = (event: { preventDefault: () => void }) => event.preventDefault();
const page = (key: string, label: string, description?: string) => ({
  key,
  label,
  href: `#${key}`,
  icon: null,
  description,
  onClick: stay,
});

const NAV: readonly ShellNavGroup[] = [
  { key: 'main', items: [page('overview', 'Overview')] },
  {
    key: 'manage',
    items: [
      {
        key: 'settings',
        label: 'Settings',
        icon: null,
        items: [
          page('themes', 'Themes', 'Looks and web addresses'),
          page('access', 'Admins and access', 'Who can sign in here'),
        ],
      },
    ],
  },
];

function renderShell(layout: ShellLayout, activeKey = 'overview') {
  return renderMaker(
    <AppShell nav={NAV} navMode={layout} activeKey={activeKey}>
      <button type="button">Page action</button>
    </AppShell>,
  );
}

const trigger = () => screen.getByRole('button', { name: 'Settings' });
const flyout = () => screen.queryByRole('region', { name: 'Settings' });

describe('AppShell section in the rail', () => {
  it('opens a flyout beside the rail with every page and its description', async () => {
    renderShell('rail');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(flyout()).toBeNull();
    await userEvent.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    const panel = within(flyout() as HTMLElement);
    expect(panel.getByRole('link', { name: /Themes/ })).toHaveAccessibleDescription(
      'Looks and web addresses',
    );
    expect(panel.getByRole('link', { name: /Admins and access/ })).toBeInTheDocument();
  });

  it('moves focus to the current page, else the first page', async () => {
    renderShell('rail', 'access');
    await userEvent.click(trigger());
    expect(screen.getByRole('link', { name: /Admins and access/ })).toHaveFocus();
    expect(screen.getByRole('link', { name: /Admins and access/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('marks the section trigger while one of its pages is current', () => {
    renderShell('rail', 'themes');
    expect(trigger()).toHaveAttribute('data-active', 'true');
  });

  it('looks selected while it is open, whatever page is current', async () => {
    renderShell('rail', 'overview');
    const plate = () => declarationsFor(trigger()).background;
    const closed = plate();
    await userEvent.click(trigger());
    expect(trigger()).toHaveAttribute('data-active', 'true');
    expect(plate()).not.toBe(closed);
    await userEvent.keyboard('{Escape}');
    expect(trigger()).not.toHaveAttribute('data-active');
  });

  it('is the only place that looks selected while it is open', async () => {
    const people = {
      key: 'people',
      label: 'People',
      icon: null,
      items: [page('members', 'Members')],
    };
    renderMaker(
      <AppShell nav={[...NAV, { key: 'more', items: [people] }]} navMode="rail" activeKey="members">
        page
      </AppShell>,
    );
    const colours = (name: string) => {
      const button = screen.getByRole('button', { name });
      return [button, button.firstElementChild as Element].map(
        (part) => getComputedStyle(part).backgroundColor,
      );
    };
    const selected = colours('People');
    const plain = colours('Settings');
    expect(selected).not.toEqual(plain);
    await userEvent.click(trigger());
    expect([colours('Settings'), colours('People')]).toEqual([selected, plain]);
  });

  it('closes when the keyboard moves on past it', async () => {
    renderShell('rail', 'access');
    await userEvent.click(trigger());
    await userEvent.tab();
    expect(flyout()).toBeNull();
    expect(screen.getByRole('button', { name: 'Page action' })).toHaveFocus();
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    renderShell('rail');
    await userEvent.click(trigger());
    await userEvent.keyboard('{Escape}');
    expect(flyout()).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('closes from its close button, focus back on the trigger', async () => {
    renderShell('rail');
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('button', { name: 'Close menu' }));
    expect(flyout()).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('is as tall as the rail, not only as its list', async () => {
    renderShell('rail');
    const frame = screen.getByRole('navigation').parentElement?.parentElement as HTMLElement;
    expect(declarationsFor(frame).position).toBe('relative');
    await userEvent.click(trigger());
    expect(declarationsFor(frame).position).toBe('static');
  });

  it('closes when the pointer goes down outside it', async () => {
    renderShell('rail');
    await userEvent.click(trigger());
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Page action' }));
    expect(flyout()).toBeNull();
  });

  it('closes after a page is chosen, and toggles from the trigger', async () => {
    renderShell('rail');
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('link', { name: /Themes/ }));
    expect(flyout()).toBeNull();
    await userEvent.click(trigger());
    await userEvent.click(trigger());
    expect(flyout()).toBeNull();
  });

  it('has no serious axe issues while open', async () => {
    const { container } = renderShell('rail', 'themes');
    await userEvent.click(trigger());
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});

describe('AppShell section whose pages have a photo', () => {
  const photo = (key: string) => `/photos/${key}.webp`;
  const WITH_PHOTOS: readonly ShellNavGroup[] = [
    {
      key: 'manage',
      items: [
        {
          key: 'settings',
          label: 'Settings',
          icon: null,
          items: [
            { ...page('themes', 'Themes', 'Looks and web addresses'), image: photo('themes') },
            { ...page('access', 'Admins and access'), image: photo('access') },
          ],
        },
      ],
    },
  ];
  const renderPhotos = (layout: ShellLayout) =>
    renderMaker(
      <AppShell nav={WITH_PHOTOS} navMode={layout} activeKey="access">
        page
      </AppShell>,
    );
  const photosIn = (root: HTMLElement) =>
    [...root.querySelectorAll('img')].map((img) => [img.getAttribute('src'), img.alt]);

  it('draws each page as a card with its photo, which a screen reader skips', async () => {
    renderPhotos('rail');
    await userEvent.click(trigger());
    expect(photosIn(flyout() as HTMLElement)).toEqual([
      [photo('themes'), ''],
      [photo('access'), ''],
    ]);
    expect(screen.getByRole('link', { name: 'Themes' })).toHaveAccessibleDescription(
      'Looks and web addresses',
    );
    expect(screen.getByRole('link', { name: 'Admins and access' })).toHaveFocus();
  });

  it('draws the photos at one size, whatever the window', async () => {
    renderPhotos('rail');
    await userEvent.click(trigger());
    const sizes = [...(flyout() as HTMLElement).querySelectorAll('img')].map((img) => {
      const { width, height } = declarationsFor(img);
      return [width, height];
    });
    expect(sizes).toEqual([
      ['100px', '100px'],
      ['100px', '100px'],
    ]);
  });

  it('draws the photo in place of the tile in the list of the full menu', () => {
    const { container } = renderPhotos('full');
    expect(photosIn(container)).toEqual([
      [photo('themes'), ''],
      [photo('access'), ''],
    ]);
  });

  it('has no serious axe issues while open', async () => {
    const { container } = renderPhotos('rail');
    await userEvent.click(trigger());
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});

describe('AppShell section in the full sidebar', () => {
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('brings its pages into view when it opens, and not when it closes', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderShell('full', 'overview');
    expect(scrollIntoView).not.toHaveBeenCalled();
    await userEvent.click(trigger());
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    await userEvent.click(trigger());
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('starts its name where the other names start', () => {
    renderShell('full');
    expect(declarationsFor(trigger())['text-align']).toBe('start');
  });

  it('lists its pages under the row, open while one of them is current', () => {
    renderShell('full', 'access');
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Admins and access' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(flyout()).toBeNull();
  });

  it('starts closed elsewhere and toggles in place', async () => {
    renderShell('full');
    expect(screen.queryByRole('link', { name: 'Themes' })).toBeNull();
    await userEvent.click(trigger());
    expect(screen.getByRole('link', { name: 'Themes' })).toBeVisible();
    await userEvent.click(trigger());
    expect(screen.queryByRole('link', { name: 'Themes' })).toBeNull();
  });
});
