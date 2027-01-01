import { TextArea } from '@open-lms/maker-ui';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MakerColors } from '../maker-colors';

afterEach(cleanup);

const WHITE = 'rgb(255, 255, 255)';

it('has light labels on the glass, and dark words in the white field', () => {
  render(
    <MakerColors>
      <TextArea label="Message" />
    </MakerColors>,
  );
  expect(getComputedStyle(screen.getByText('Message')).color).toBe(WHITE);
  expect(getComputedStyle(screen.getByRole('textbox')).color).not.toBe(WHITE);
});
