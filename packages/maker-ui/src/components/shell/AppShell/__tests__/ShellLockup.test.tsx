import { screen } from '@testing-library/react';
import type { AnchorHTMLAttributes, JSX } from 'react';
import { describe, expect, it } from 'vitest';
import { renderMaker } from '../../../../test/render';
import { ruleWithin } from '../../../inputs/TextArea/__tests__/css';
import { makerAdditiveTokens } from '../../../../theme/tokens';
import { ShellLockup } from '../ShellLockup';

describe('ShellLockup', () => {
  it('is one link home, named by its label; the mark and word are decorative', () => {
    renderMaker(<ShellLockup href="/" label="Admin, go to overview" word="Admin" mark="◆" />);
    const link = screen.getByRole('link', { name: 'Admin, go to overview' });
    expect(link).toHaveAttribute('href', '/');
    expect(screen.getByText('Admin')).toHaveAttribute('aria-hidden', 'true');
  });

  it('can put a mark that is dark itself on a light tile', () => {
    const tile = (): string => getComputedStyle(screen.getByText('◆')).backgroundColor;
    const mark = { href: '/', label: 'Home', word: 'Admin', mark: '◆' };
    const { rerender } = renderMaker(<ShellLockup {...mark} />);
    const usual = tile();
    rerender(<ShellLockup {...mark} isOnLight />);
    expect(screen.getByText('◆')).toHaveStyle({
      backgroundColor: makerAdditiveTokens.shell.onRail,
    });
    expect(usual).not.toBe(tile());
  });

  it('is 44px to a thumb, and drawn as small as before', () => {
    renderMaker(<ShellLockup href="/" label="Home" word="" mark="◆" />);
    const area = ruleWithin(screen.getByRole('link'), '@media (pointer: coarse)', '::after');
    expect(area).toContain('inset:-2px');
    expect(screen.getByText('◆')).toHaveStyle({ width: '40px', height: '40px' });
  });

  it('renders through a router link component', () => {
    const RouterLink = (props: AnchorHTMLAttributes<HTMLAnchorElement>): JSX.Element => (
      <a data-router="" {...props} />
    );
    renderMaker(
      <ShellLockup href="/" label="Home" word="Admin" mark="◆" linkComponent={RouterLink} />,
    );
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('data-router');
  });
});
