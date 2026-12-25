import { describe, expect, it } from 'vitest';
import type { UnitRoleResult } from '../../_actions/unit-role';
import { takeManager, unitResultCopy } from '../units';

describe('what a change of a unit manager says', () => {
  it('names the person once it is done', () => {
    expect(unitResultCopy({ kind: 'given' }, 'Farid')).toBe('Farid is now a manager of this unit.');
  });

  it('says what still gives the role after a removal', () => {
    expect(unitResultCopy({ kind: 'removed', still: ['scim'] }, 'Farid')).toBe(
      'Removed here, but Farid is still a manager from your directory sync.',
    );
  });

  it('gives the reference when there is one', () => {
    expect(unitResultCopy({ kind: 'failed', requestId: 'req-7' }, 'Farid')).toContain('req-7');
  });

  it.each<UnitRoleResult['kind']>([
    'given',
    'deactivated',
    'by_source',
    'gone',
    'refused',
    'above_you',
    'unreachable',
    'signed_out',
  ])('has words with no em dash for %s', (kind) => {
    const text = unitResultCopy({ kind, still: [], requestId: null } as UnitRoleResult, 'Farid');
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toContain('\u2014');
  });
});

describe('the question before a manager is taken off a unit', () => {
  it('says what managing it gave them, and that it can be undone', () => {
    const { title, message } = takeManager('Grace Mbeki', 'Sales', ['manual']);
    expect(title).toBe('Remove Grace Mbeki as a manager of Sales?');
    expect(message).toMatch(/lets them see its people.*you can make them a manager again\.$/);
  });

  it('does not offer to do it again for someone deactivated, which is refused', () => {
    const { message } = takeManager('Grace Mbeki', 'Sales', ['manual'], true);
    expect(message).toMatch(/They keep their account and courses\.$/);
    expect(message).not.toContain('again');
  });

  it('says that a sync which also gives it keeps it', () => {
    expect(takeManager('Grace Mbeki', 'Sales', ['manual', 'scim']).message).toBe(
      'Also given by your directory sync. Removing it here will not take it away.',
    );
  });
});
