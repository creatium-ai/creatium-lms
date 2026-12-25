import { createMakerTheme, type SkinPart } from '@open-lms/maker-ui';
import { describe, expect, it } from 'vitest';
import { ADMIN_LOOK } from '..';

const theme = createMakerTheme(ADMIN_LOOK as object);
const startOf = (part: SkinPart): number => {
  const { paddingInline, paddingInlineStart } = theme.maker.skin?.[part]?.(theme, {}) ?? {};
  return parseInt(String(paddingInlineStart ?? paddingInline), 10);
};

describe('the fields of the admin pages', () => {
  it.each(['select', 'textArea'] as const)('start their text where a field does: %s', (part) => {
    expect(startOf(part)).toBe(startOf('field'));
  });
});
