import { cleanup, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { LearnerMessage } from '../../../(learner)/_ui/LearnerMessage';
import { LanguageProvider } from '../../../_language/LanguageProvider';
import { StateCard } from '../../_ui/StateCard';
import { PageNotFound } from '../../_ui/pages';
import { GoogleProblemCard } from '../GoogleProblemCard';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const PATHS = { signInPath: '/auth/sign-in', signOutPath: '/auth/sign-out' };
const BRAND = { name: 'Your LMS', picture: null };
const inSpanish = (ui: ReactNode) =>
  renderInTheme(<LanguageProvider language="es">{ui}</LanguageProvider>);

afterEach(cleanup);

it('draws the messages with their buttons in Spanish', () => {
  resetNavigation('/admin');
  inSpanish(<StateCard state={{ kind: 'signed_out', requestId: null }} {...PATHS} />);
  expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeTruthy();
  cleanup();
  inSpanish(<LearnerMessage kind="page_not_found" {...PATHS} />);
  expect(screen.getByRole('link', { name: 'Volver a Mis cursos' })).toBeTruthy();
  cleanup();
  inSpanish(<PageNotFound />);
  expect(screen.getByRole('heading', { level: 1, name: 'Esta página no existe' })).toBeTruthy();
  cleanup();
  inSpanish(<GoogleProblemCard reason="wait" brand={BRAND} from="/sign-in" signUpPath={null} />);
  expect(screen.getByRole('heading', { name: 'Demasiados intentos' })).toBeTruthy();
});
