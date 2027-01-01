import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { PERSON_ID } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadSkillEvidence } from '../skill-evidence';
import { SkillEvidence } from '../SkillEvidence';

vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));

const skill = (name: string) => ({ id: crypto.randomUUID(), name });
const finished = (title: string, ...skills: string[]) => ({
  id: crypto.randomUUID(),
  title,
  completedOn: '2026-12-08',
  skills: skills.map(skill),
});
const answer = (result: object) => vi.mocked(callAdminApi).mockResolvedValue(result as never);
const load = (viewer = personWith('admin')) => loadSkillEvidence(viewer, PERSON_ID);
const rows = () => screen.getAllByRole('listitem').map((row) => row.textContent);

beforeEach(() => vi.mocked(callAdminApi).mockReset());
afterEach(cleanup);

describe('what a person finished for skills', () => {
  it('names each course with its skills and its day', () => {
    const courses = [finished('Price talks', 'Forecasting', 'Negotiation')];
    renderInTheme(<SkillEvidence view={{ kind: 'finished', courses, more: false }} />);
    expect(rows()).toEqual(['Price talksForecasting, Negotiation • Dec 8, 2026']);
    expect(screen.queryByRole('button', { name: 'Show all' })).toBeNull();
  });

  it('opens with five, and says at the end that there are older ones', () => {
    const courses = Array.from({ length: 7 }, (_, n) => finished(`Course ${n}`, 'Negotiation'));
    renderInTheme(<SkillEvidence view={{ kind: 'finished', courses, more: true }} />);
    expect(rows()).toHaveLength(5);
    expect(screen.queryByText('Only the newest are shown.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(rows()).toHaveLength(7);
    expect(screen.getByText('Only the newest are shown.')).toBeTruthy();
  });
});

describe('reading it', () => {
  it('gives nothing where there is nothing to show', async () => {
    const courses = [finished('Price talks', 'Negotiation')];
    answer({ ok: true, data: { courses, more: false } });
    expect(await load()).toEqual({ kind: 'finished', courses, more: false });
    answer({ ok: true, data: { courses: [], more: false } });
    expect(await load()).toBeNull();
    answer({ ok: false, kind: 'not_found' });
    expect(await load()).toBeNull();
    answer({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await load()).toEqual({ kind: 'problem' });
  });

  it('is not asked for by a viewer who may not see progress', async () => {
    expect(await load({ ...personWith(), permissions: [] })).toBeNull();
    expect(callAdminApi).not.toHaveBeenCalled();
  });
});
