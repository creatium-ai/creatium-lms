import type { Setup } from '@open-lms/contracts';
import { fireEvent, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { freshLocalStorage } from '../../../../test/local-storage';
import { renderInTheme } from '../../../../test/render';
import type { BrandView } from '../../../_api/brand';
import { SetupWizard, type SetupWizardProps } from '../SetupWizard';

export const COMPANY = 'd7f6c1c8-0f0f-4c1c-9d1e-0c6a1c7a0001';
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
  adminHome: null,
};

export function followHistory(): void {
  freshLocalStorage();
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
      initial={FRESH}
      product={{ name: 'Your LMS', picture: null }}
      brand={PLAIN}
      fallback="paper"
      standard={null}
      person="Ria Shah"
      firstName="Ria"
      address="https://learn.example.org/north-school"
      mailReady
      mail={null}
      {...props}
    />,
  );
}

export const heading = (): HTMLElement => screen.getByRole('heading', { level: 1 });
export const button = (name: string): HTMLButtonElement => screen.getByRole('button', { name });
export const radio = (name: string): HTMLInputElement => screen.getByRole('radio', { name });
export const press = (name: string): boolean => fireEvent.click(button(name));
