import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { LearnerLayoutScope } from '../LearnerLayoutScope';

afterEach(cleanup);

const scopeOf = (layout?: Parameters<typeof LearnerLayoutScope>[0]['layout']) =>
  render(<LearnerLayoutScope layout={layout}>page</LearnerLayoutScope>).container
    .firstElementChild as HTMLElement;

it('changes nothing until something else than the standard is chosen', () => {
  const standard = { ground: 'picture', text: 'standard', spacing: 'standard' } as const;
  for (const layout of [undefined, standard]) {
    const scope = scopeOf(layout);
    expect(scope.getAttribute('style')).toBe('display: contents;');
    expect(scope.hasAttribute('data-ground')).toBe(false);
  }
});

it('says which background, text size and spacing were chosen', () => {
  const scope = scopeOf({ ground: 'plain', text: 'large', spacing: 'roomy' });
  expect(scope.dataset.ground).toBe('plain');
  expect(scope.style.getPropertyValue('--lesson-scale')).toBe('1.15');
  expect(scope.style.getPropertyValue('--lesson-gap')).toBe('1.5em');
});

it.each(['paper', 'studio'])('leaves the picture of %s out behind a plain page', (theme) => {
  const file = join(__dirname, `../../(learner)/_themes/${theme}/shell.module.css`);
  const rule = /\[data-ground='plain'\][^{]*\.main::after \{([^}]*)\}/.exec(
    readFileSync(file, 'utf8'),
  );
  expect(rule?.[1]).toContain('background: ');
  expect(rule?.[1]).not.toContain('url(');
});
