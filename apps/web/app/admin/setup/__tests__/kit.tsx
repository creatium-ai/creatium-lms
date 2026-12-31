import type { Setup } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { freshLocalStorage } from '../../../../test/local-storage';
import { renderInTheme } from '../../../../test/render';
import type { BrandView } from '../../../_api/brand';
import { SetupWizard, type SetupWizardProps } from '../SetupWizard';

export const COMPANY = 'd7f6c1c8-0f0f-4c1c-9d1e-0c6a1c7a0001';
/** Whose setup it is: this company and one of its people. */
export const OWNER = `${COMPANY}:ria`;
export const FRESH: Setup = {
  name: 'North School',
  version: 0,
  completedAt: null,
  choices: null,
  slug: 'north-school',
};
export const DONE: Setup = { ...FRESH, version: 1, completedAt: '2026-12-22T10:00:00Z' };
export const PLAIN: BrandView = {
  name: null,
  look: null,
  theme: null,
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
};

export function followHistory(): void {
  freshLocalStorage();
  sessionStorage.clear();
  for (const change of ['pushState', 'replaceState'] as const) {
    const original = history[change].bind(history);
    vi.spyOn(history, change).mockImplementation((...args) => {
      original(...args);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
  }
}

export function openWizard(step = '', props: Partial<SetupWizardProps> = {}) {
  history.replaceState(null, '', `/admin/setup${step && `?step=${step}`}`);
  return renderInTheme(
    <SetupWizard
      organisationId={COMPANY}
      owner={OWNER}
      initial={FRESH}
      product={{ name: 'Your LMS', picture: null }}
      brand={PLAIN}
      canReadWebsite
      fallback="paper"
      standard={null}
      person="Ria Shah"
      firstName="Ria"
      address="https://learn.example.org/north-school"
      mailReady
      mail={null}
      canEnrol
      {...props}
    />,
  );
}

export const heading = (): HTMLElement => screen.getByRole('heading', { level: 1 });
export const button = (name: string): HTMLButtonElement => screen.getByRole('button', { name });
export const radio = (name: string): HTMLInputElement => screen.getByRole('radio', { name });
export const press = (name: string): boolean => fireEvent.click(button(name));

/** The page read again: what was in memory is gone, and the address and the tab stay. */
export function reload(props: Partial<SetupWizardProps> = {}) {
  cleanup();
  return openWizard(new URLSearchParams(location.search).get('step') ?? '', props);
}
