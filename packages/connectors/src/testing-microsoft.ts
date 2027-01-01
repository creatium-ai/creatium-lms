import { startFakeAccounts, type FakeAccounts } from './testing-accounts.js';

export interface FakeItem {
  id: string;
  name: string;
  /** Left out, it is a folder. */
  mimeType?: string;
  bytes?: Buffer;
  /** What is said of its size, when that is not what it is. */
  size?: number;
  /** The folder it is in. Left out, the top of the drive. */
  in?: string;
}

export interface FakeMicrosoft extends FakeAccounts {
  /** Each account's drive. */
  items: Map<string, FakeItem[]>;
  /** Where the bytes of a file are said to be. */
  store: string;
}

const ROOT = '/v1.0/me/drive';
// Pages are kept small whatever is asked, so that every test goes through paging.
const PAGE = 2;

const shown = ({ id, name, mimeType, bytes, size }: FakeItem) => ({
  id,
  name,
  size: size ?? bytes?.length ?? 0,
  ...(mimeType ? { file: { mimeType } } : { folder: { childCount: 1 } }),
});

function childrenOf(items: FakeItem[], folder: string | undefined, { searchParams }: URL) {
  const inside = items.filter((item) => item.in === folder);
  const start = Number(searchParams.get('$skiptoken') ?? 0);
  const end = start + PAGE;
  const link = `https://graph.microsoft.com${ROOT}/root/children?$skiptoken=${end}`;
  const next = end < inside.length ? { '@odata.nextLink': link } : {};
  return { value: inside.slice(start, end).map(shown), ...next };
}

/** A stand-in for Microsoft's sign-in, a person's OneDrive and the store behind it. */
export async function startFakeMicrosoft(): Promise<FakeMicrosoft> {
  const items: FakeMicrosoft['items'] = new Map();
  const everything = () => [...items.values()].flat();
  const fake: FakeMicrosoft = Object.assign(await startFakeAccounts('microsoft'), {
    items,
    store: 'https://example-my.sharepoint.com',
    data: (account: string, url: URL) => {
      const own = items.get(account) ?? [];
      const [, folder] = /\/items\/([^/]+)\/children$/.exec(url.pathname) ?? [];
      if (url.pathname.endsWith('/children')) {
        return childrenOf(own, folder, url);
      }
      const item = own.find(({ id }) => url.pathname === `${ROOT}/items/${id}`);
      return item ? shown(item) : {};
    },
    content: (account: string, { pathname }: URL) => {
      const [, wanted] = /\/items\/([^/]+)\/content$/.exec(pathname) ?? [];
      if (wanted) {
        return { location: `${fake.store}/download/${wanted}` };
      }
      const [, stored] = /^\/download\/([^/]+)$/.exec(pathname) ?? [];
      // The store is asked without a token, as the real one wants it.
      const bytes =
        account === '' ? everything().find(({ id }) => id === stored)?.bytes : undefined;
      return bytes && { bytes };
    },
  });
  return fake;
}
