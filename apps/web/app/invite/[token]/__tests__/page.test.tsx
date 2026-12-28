import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { openInvite } from '../../../_api/open-invite';
import { joinInviteAction } from '../../_actions/password-action';
import { CREATE, joinTitle, NOT_VALID, PASSWORD, REFUSED, REFUSED_TITLE } from '../../_ui/copy';
import CompanyInvitePage from '../../../[company]/invite/[token]/page';
import { readCompany } from '../../../_api/company';
import InvitePage, { dynamic, metadata } from '../page';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../../_api/open-invite', () => ({ openInvite: vi.fn() }));
vi.mock('../../../_api/company', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../../_api/company')),
  readCompany: vi.fn(),
}));
vi.mock('../../_actions/password-action', () => ({ joinInviteAction: vi.fn() }));

const open = vi.mocked(openInvite);
// Made at run time: a literal that looks like a secret would trip the secrets scan.
const LINK_PART = ['one', 'time', 'part'].join('-');
const TYPED = ['harbour', 'Quay', '2026'].join('-');
const show = async (token: string | undefined) =>
  renderInTheme(await InvitePage({ params: Promise.resolve({ token }) }));

beforeEach(() => {
  open.mockReset();
  // jsdom has no scrolling of its own, and a form that could not be sent scrolls to its problem.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('the invite page', () => {
  it('opens the link in its address and shows the invite', async () => {
    open.mockResolvedValue({
      kind: 'open',
      invite: { organisationName: 'Northwind School', email: 'ana@example.com', landing: '/' },
    });
    await show(LINK_PART);
    expect(open).toHaveBeenCalledWith(LINK_PART);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      joinTitle('Northwind School'),
    );
  });

  it('shows the one "no longer valid" page for a link the API does not know', async () => {
    open.mockResolvedValue({ kind: 'invalid' });
    await show(LINK_PART);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(NOT_VALID);
  });

  it('says when the invite is not for the account signed in with, and nothing about either', async () => {
    open.mockResolvedValue({
      kind: 'open',
      invite: {
        organisationName: 'Northwind School',
        email: 'ana@example.com',
        landing: '/',
        company: 'northwind',
      },
    });
    renderInTheme(
      await InvitePage({
        params: Promise.resolve({ token: LINK_PART }),
        searchParams: Promise.resolve({ [REFUSED]: '1' }),
      }),
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(REFUSED_TITLE);
    expect(document.body.textContent).not.toMatch(/Northwind|ana@/);
  });

  it('lets the person in through its own server action, for the link in its address', async () => {
    const create = vi.mocked(joinInviteAction);
    create.mockResolvedValue({ kind: 'unavailable' });
    open.mockResolvedValue({
      kind: 'open',
      invite: {
        organisationName: 'Northwind School',
        email: 'ana@example.com',
        landing: '/',
        account: 'needs_password',
      },
    });
    await show(LINK_PART);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(PASSWORD), TYPED);
    await user.click(screen.getByRole('button', { name: CREATE }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0]).toEqual([LINK_PART, { name: '', password: TYPED }]);
  });

  describe('at the address of a company', () => {
    const company = vi.mocked(readCompany);
    const at = async (address: string) =>
      renderInTheme(
        await CompanyInvitePage({
          params: Promise.resolve({ company: address, token: LINK_PART }),
        }),
      );
    const invite = { organisationName: 'Harbour', email: 'ana@example.com', landing: '/' } as const;

    // In braces: Vitest calls whatever this returns after the test.
    beforeEach(() => {
      company.mockReset().mockImplementation(async (slug) => ({
        ok: true,
        data: { name: slug.toUpperCase(), look: null, logo: null, icon: null, signIn: null },
      }));
    });

    it("shows the look of the company the invite is from, not the address's", async () => {
      open.mockResolvedValue({ kind: 'open', invite: { ...invite, company: 'harbour' } });
      await at('another');
      expect(company).toHaveBeenCalledTimes(1);
      expect(company).toHaveBeenCalledWith('harbour');
      expect(screen.getByText('HARBOUR')).toBeTruthy();
    });

    it('names no company where the invite names none', async () => {
      open.mockResolvedValue({ kind: 'open', invite });
      await at('another');
      expect(company).not.toHaveBeenCalled();
      expect(screen.queryByText('ANOTHER')).toBeNull();
    });

    it("keeps the address's look for a link that no longer works", async () => {
      open.mockResolvedValue({ kind: 'invalid' });
      await at('harbour');
      expect(screen.getByText('HARBOUR')).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(NOT_VALID);
    });
  });

  it('is read afresh each time and kept out of search results', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
