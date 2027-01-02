import type { PageDoc } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { TermsFrom } from '../GlossaryMarks';
import { PageBody } from '../PageBody';

afterEach(cleanup);

const doc: PageDoc = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'The margin is thin.' }] }],
};
const body = <PageBody doc={doc} pictureAt={(id) => id} />;
const TERM = { id: 'a', term: 'margin', meaning: '<b>What</b> is left' };

it('says what a term means after the word, as plain text, and takes it away again', () => {
  const { container } = renderInTheme(<TermsFrom terms={[TERM]}>{body}</TermsFrom>);
  const word = screen.getByRole('button', { name: 'margin' });
  expect(container.textContent).toBe('The margin is thin.');
  fireEvent.click(word);
  expect(word.getAttribute('aria-expanded')).toBe('true');
  expect(container.textContent).toBe('The margin (<b>What</b> is left) is thin.');
  fireEvent.click(word);
  expect(container.textContent).toBe('The margin is thin.');
});

it('marks nothing in a page outside of a course', () => {
  const { container } = renderInTheme(body);
  expect(container.textContent).toBe('The margin is thin.');
  expect(screen.queryByRole('button')).toBeNull();
});
