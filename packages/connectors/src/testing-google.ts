import { startFakeAccounts, type FakeAccounts } from './testing-accounts.js';

export interface FakeFile {
  id: string;
  name: string;
  webViewLink?: string;
}

export interface FakeGoogle extends FakeAccounts {
  /** Each account's files, latest first. */
  files: Map<string, FakeFile[]>;
  /** Files a person can pick, by id. */
  picks: Map<string, FakePick>;
}

export interface FakePick {
  name: string;
  bytes: Buffer;
  /** What Google says of its size, when that is not what it is. Null for a document of its own. */
  size?: number | null;
  trashed?: boolean;
}

const ONE = /^\/drive\/v3\/files\/([\w-]+)$/;

function described(id: string, { name, bytes, size = bytes.length, trashed = false }: FakePick) {
  return { id, name, trashed, ...(size === null ? {} : { size: String(size) }) };
}

// Pages are kept small whatever is asked, so that every test goes through paging.
const PAGE = 2;

/** A stand-in for Google's sign-in and Drive. */
export async function startFakeGoogle(): Promise<FakeGoogle> {
  const files: FakeGoogle['files'] = new Map();
  const picks: FakeGoogle['picks'] = new Map();
  const pickAt = ({ pathname }: URL) => {
    const id = ONE.exec(pathname)?.[1] ?? '';
    const pick = picks.get(id);
    return pick && { id, pick };
  };
  const content: FakeAccounts['content'] = (_account, url) => {
    const found = url.searchParams.get('alt') === 'media' ? pickAt(url) : undefined;
    return found && { bytes: found.pick.bytes };
  };
  const data: FakeAccounts['data'] = (account, url) => {
    const found = pickAt(url);
    if (found) {
      return described(found.id, found.pick);
    }
    const { searchParams } = url;
    const own = files.get(account) ?? [];
    const start = Number(searchParams.get('pageToken') ?? 0);
    const end = start + PAGE;
    const next = end < own.length ? { nextPageToken: String(end) } : {};
    return { files: own.slice(start, end), ...next };
  };
  return Object.assign(await startFakeAccounts('google'), { files, picks, data, content });
}
