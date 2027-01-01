import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STANDARD_LAYOUT } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { groundOf, type Shown } from '../layout-ground';

const OWN_LOOK = { mainColor: '#5B2A6E', accentColor: '#E07A5F' };
const MUTED = 'grayscale(1) brightness(1.03)';
const behind = (shown: Partial<Shown> = {}) =>
  groundOf({
    layout: STANDARD_LAYOUT,
    theme: 'atlas',
    look: STANDARD_LOOK,
    own: null,
    standard: '/ground.webp',
    ...shown,
  });
const frameOf = (theme: 'paper' | 'studio') =>
  readFileSync(
    join(__dirname, `../../../../../(learner)/_themes/${theme}/shell.module.css`),
    'utf8',
  );

describe('the sample draws what is behind the learner pages as they do', () => {
  it('mutes the picture of Paper once the company has colors of its own, and only there', () => {
    expect(behind().filter).toBeUndefined();
    expect(behind({ look: OWN_LOOK }).filter).toBe(MUTED);
    expect(behind({ look: OWN_LOOK, theme: 'studio' }).filter).toBeUndefined();
    expect(frameOf('paper')).toContain(`filter: ${MUTED}`);
  });

  it('draws a veil over a picture, and none over the room itself', () => {
    expect(behind().background).toContain('linear-gradient(var(--veil');
    expect(behind({ theme: 'studio' }).background).toBe('url("/ground.webp") center / cover');
    const own = behind({ theme: 'studio', own: '/own.webp' }).background;
    expect(own).toMatch(/^linear-gradient.*own\.webp/);
  });

  it('leaves a plain color as it is', () => {
    const layout = { ...STANDARD_LAYOUT, ground: 'plain' } as const;
    const plain = behind({ layout, look: OWN_LOOK, own: '/own.webp' });
    expect(plain).toEqual({ background: 'var(--paper, #fefbf6)' });
    const rule = /\[data-ground='plain'\][^{]*\.main::after \{([^}]*)\}/.exec(frameOf('paper'));
    expect(rule?.[1]).toContain('filter: none');
  });
});
