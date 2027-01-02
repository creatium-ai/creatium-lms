import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { InLanguage, KeepLanguage, LanguageProvider, useTexts } from '../LanguageProvider';

const Word = () => <p>{useTexts({ en: 'Language', es: 'Idioma' })}</p>;

afterEach(cleanup);

it('is in English where nobody said a language', () => {
  render(<Word />);
  expect(screen.getByText('Language')).toBeTruthy();
});

it('gives the texts of the page, and of a part in a language of its own', () => {
  render(
    <LanguageProvider language="es">
      <Word />
      <InLanguage language="en">
        <Word />
      </InLanguage>
    </LanguageProvider>,
  );
  expect(screen.getByText('Idioma').closest('[lang]')).toBeNull();
  expect(screen.getByText('Language').closest('[lang]')?.getAttribute('lang')).toBe('en');
});

it('keeps the language for the next visit', () => {
  render(<KeepLanguage language="es" />);
  expect(document.cookie).toContain('lms_language=es');
});
