import { buildZip, type ZipEntrySpec } from '../../package/__tests__/zip-builder.js';
import { type H5pPlayer } from '../player.js';

/** Stands in for `h5p-standalone`: what is asked here is where its files are, not what they do. */
export const FAKE_PLAYER: H5pPlayer = {
  folder: '/_lms/0123456789abcdef/h5p/',
  files: new Map([
    ['main.bundle.js', { body: Buffer.from('/* main */'), contentType: 'text/javascript' }],
    ['frame.bundle.js', { body: Buffer.from('/* frame */'), contentType: 'text/javascript' }],
    ['styles/h5p.css', { body: Buffer.from('/* styles */'), contentType: 'text/css' }],
  ]),
  results: { path: '/_lms/fedcba9876543210/player.js', source: '/* results */' },
};

export const ASKS = "this.createXAPIEventTemplate('answered'); this.triggerXAPIScored(1, 1);";
export const SAYS_NOTHING = 'this.attach = () => undefined;';

const needs = (name: string) => ({ machineName: name, majorVersion: 1, minorVersion: 0 });

/** A library of an .h5p file with one script, and the libraries it uses. */
export const library = (name: string, script: string, ...uses: string[]): ZipEntrySpec[] => [
  {
    name: `${name}-1.0/library.json`,
    data: JSON.stringify({
      preloadedJs: [{ path: 'a.js' }],
      preloadedDependencies: uses.map(needs),
    }),
  },
  { name: `${name}-1.0/a.js`, data: script },
];

/** What describes a file that plays with this library, as H5P tools write it. */
export const described = (name: string, title = 'Fire safety quiz'): ZipEntrySpec => ({
  name: 'h5p.json',
  data: JSON.stringify({ title, mainLibrary: name, preloadedDependencies: [needs(name)] }),
});

export const content = (of: unknown = {}): ZipEntrySpec => ({
  name: 'content/content.json',
  data: JSON.stringify(of),
});

export const quizEntries = (script = ASKS): ZipEntrySpec[] => [
  described('H5P.Quiz'),
  content({ question: 'Where is the exit?' }),
  ...library('H5P.Quiz', script),
];

export const quiz = (script?: string, extra: ZipEntrySpec[] = []): Buffer =>
  buildZip([...quizEntries(script), ...extra]);
