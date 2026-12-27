import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { CaptionsList } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { CAPTIONS_COPY as C, movedText, perhapsOwnText } from '../captions-copy';
import { CaptionsScreen } from '../CaptionsScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const OURS = new File(['WEBVTT'], 'ours.vtt');
const OTHER = new File(['WEBVTT'], 'another.vtt');

/** The German captions of the video, kept and compared as the API does it. */
let german: { file: string; savedAt: string } | null;
let saves: number;
let lose: 'nothing' | 'request' | 'answer';
/** What a colleague does right after a request of ours was lost. */
let meanwhile: (() => void) | null;

function keep(file: string): void {
  saves += 1;
  german = { file, savedAt: `2026-05-01T08:00:0${saves}.000Z` };
}
const listNow = (): CaptionsList =>
  german ? { languages: ['de'], savedAt: { de: german.savedAt } } : { languages: [], savedAt: {} };

function change(wanted: string | null, seen: string | null): Response {
  if (seen === (german?.savedAt ?? 'none')) {
    if (wanted === null) {
      german = null;
    } else {
      keep(wanted);
    }
  } else if (wanted !== (german?.file ?? null)) {
    return Response.json({ error: { code: 'conflict', paths: ['savedAt'] } }, { status: 409 });
  }
  return Response.json(listNow());
}

const server: typeof fetch = async (address, init) => {
  const url = new URL(String(address), 'http://lms.test');
  if (!init?.method) {
    return Response.json(listNow());
  }
  const wanted = init.method === 'PUT' ? (init.body as File).name : null;
  const lost = lose;
  lose = 'nothing';
  const answer = lost === 'request' ? undefined : change(wanted, url.searchParams.get('savedAt'));
  if (lost === 'nothing' && answer) {
    return answer;
  }
  meanwhile?.();
  throw new TypeError('connection lost');
};

const show = () =>
  renderInTheme(
    <CaptionsScreen
      course={{ id: COURSE_ID, title: 'Renewals' }}
      videoId="55555555-5555-4555-8555-555555555501"
      captions={listNow()}
    />,
  );
async function add(file = OURS): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${C.language}`) }));
  fireEvent.click(await screen.findByRole('option', { name: 'German' }));
  const form = screen.getByRole('form', { name: C.add });
  fireEvent.change(form.querySelector('input[type="file"]')!, { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: C.add }));
}
function replace(file = OURS): void {
  fireEvent.click(screen.getByRole('button', { name: `${C.replace}: German` }));
  fireEvent.change(screen.getByLabelText(`${C.file}: German`, { selector: 'input' }), {
    target: { files: [file] },
  });
}
async function remove(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: `${C.remove}: German` }));
  const question = await screen.findByRole('alertdialog');
  fireEvent.click(within(question).getByRole('button', { name: C.remove }));
}
const says = async (text: string) => expect(await screen.findByText(text)).toBeTruthy();
/** The question takes a moment to close, and that would shut a list opened before it is gone. */
async function saysRemoved(): Promise<void> {
  await says('German removed.');
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
}

beforeEach(() => {
  german = null;
  saves = 0;
  lose = 'nothing';
  meanwhile = null;
  vi.stubGlobal('fetch', vi.fn(server));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the same file pressed again after its answer was lost', () => {
  it.each(['answer', 'request'] as const)(
    'is there in the end when the %s was lost',
    async (what) => {
      keep('the old one');
      show();
      lose = what;
      replace();
      await says(C.eitherFile);
      replace();
      await says('German replaced.');
      expect(german?.file).toBe(OURS.name);
      // The old one and ours: what had arrived is not saved a second time.
      expect(saves).toBe(2);
    },
  );

  it('is done when it was added and had arrived', async () => {
    show();
    lose = 'answer';
    await add();
    await says(C.listed('German'));
    replace();
    await says('German replaced.');
    expect(saves).toBe(1);
  });

  it('is added when it had not arrived', async () => {
    show();
    lose = 'request';
    await add();
    await says(C.notThere);
    await add();
    await says('German added.');
    expect(german?.file).toBe(OURS.name);
  });
});

describe('captions a colleague saved while an answer was lost', () => {
  it.each(['answer', 'request'] as const)('are not replaced unseen (%s lost)', async (what) => {
    keep('the old one');
    show();
    lose = what;
    meanwhile = () => keep('theirs');
    replace();
    await says(C.eitherFile);
    replace();
    await says(perhapsOwnText('de', 'replaced'));
    expect(german?.file).toBe('theirs');
    replace();
    await says('German replaced.');
    expect(german?.file).toBe(OURS.name);
  });

  it('are not removed unseen, and not called ours when no file was lost', async () => {
    keep('the old one');
    show();
    lose = 'request';
    meanwhile = () => keep('theirs');
    await remove();
    await says(C.notThere);
    await remove();
    await says(movedText('de', 'removed'));
    expect(german?.file).toBe('theirs');
    await remove();
    await saysRemoved();
  });
});

describe('after a lost answer that did arrive', () => {
  beforeEach(async () => {
    show();
    lose = 'answer';
    await add();
    await says(C.listed('German'));
  });

  it('another file of ours is not told of a colleague', async () => {
    replace(OTHER);
    await says(perhapsOwnText('de', 'replaced'));
    replace(OTHER);
    await says('German replaced.');
    expect(german?.file).toBe(OTHER.name);
  });

  it('nor is their removal, and the language can be added anew', async () => {
    await remove();
    await says(perhapsOwnText('de', 'removed'));
    await remove();
    await saysRemoved();
    await add();
    await says('German added.');
  });
});

it('a language whose removal arrived without an answer can be added at once', async () => {
  keep('the old one');
  show();
  lose = 'answer';
  await remove();
  await saysRemoved();
  await add();
  await says('German added.');
});
