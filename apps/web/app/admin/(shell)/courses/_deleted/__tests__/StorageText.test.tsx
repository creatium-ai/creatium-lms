import { companyLimitMessage } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { StorageText } from '../StorageText';

const show = (text: string) => renderInTheme(<StorageText>{text}</StorageText>).container;

afterEach(cleanup);

describe('why something was refused', () => {
  it('leads to the deleted courses when the storage is full, and says who can give more', () => {
    expect(show(companyLimitMessage('storage', 500)).textContent).toBe(
      'This LMS has a limit of 500 MB of storage. Deleted courses and lessons count until they are gone for good. See deleted courses. For more space, ask the person who runs this LMS.',
    );
    expect(screen.getByRole('link', { name: 'See deleted courses' }).getAttribute('href')).toBe(
      '/admin/courses/deleted',
    );
  });

  it('is only the text for anything else', () => {
    expect(show(companyLimitMessage('people', 5)).textContent).toBe(
      'This LMS has a limit of 5 people. Ask the person who runs this LMS.',
    );
    expect(screen.queryByRole('link')).toBeNull();
  });
});
