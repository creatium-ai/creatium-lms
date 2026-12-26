import { spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

/** A program that is not ours, which checks every checksum of a zip and unpacks it. */
export interface ForeignReader {
  name: string;
  command: string;
  /** Exits with 0 only when the program is here. */
  probe: string[];
  /** Unpacks the zip into a folder, and exits with something else when a checksum is wrong. */
  unpack: (zip: string, into: string) => string[];
}

const PYTHON = `
import sys, zipfile
sys.stdout.reconfigure(encoding='utf-8')
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    z.extractall(sys.argv[2])
`;

const isWindows = process.platform === 'win32';

const READERS: ForeignReader[] = [
  {
    name: "Python's zipfile",
    command: isWindows ? 'python' : 'python3',
    probe: ['-c', 'import zipfile'],
    unpack: (zip, into) => ['-I', '-c', PYTHON, zip, into],
  },
  {
    name: 'bsdtar',
    // Windows has it as its tar. Elsewhere that name is another program.
    command: isWindows
      ? join(process.env.SystemRoot ?? 'C:\\\\Windows', 'System32', 'tar.exe')
      : 'bsdtar',
    probe: ['--version'],
    unpack: (zip, into) => ['-xf', zip, '-C', into],
  },
  {
    name: 'unzip',
    command: 'unzip',
    probe: ['-v'],
    unpack: (zip, into) => ['-q', zip, '-d', into],
  },
];

/** Those that are on this computer. */
export const foreignReaders = (): ForeignReader[] =>
  READERS.filter(({ command, probe }) => spawnSync(command, probe).status === 0);

/** The files that program finds in the zip, by their names. */
export async function unpackedBy(
  { command, unpack }: ForeignReader,
  zip: string,
  into: string,
): Promise<Map<string, Buffer>> {
  await mkdir(into);
  // Without a UTF-8 locale some of them write names they can read in other letters.
  const env = { ...process.env, LC_ALL: 'C.UTF-8' };
  const { status, stderr } = spawnSync(command, unpack(zip, into), { env });
  if (status !== 0) {
    throw new Error(`it stopped with ${status}: ${stderr.toString()}`);
  }
  const all = await readdir(into, { recursive: true, withFileTypes: true });
  const files = all.filter((entry) => entry.isFile());
  const read = files.map(async ({ parentPath, name }) => {
    const path = join(parentPath, name);
    return [relative(into, path).split(sep).join('/'), await readFile(path)] as const;
  });
  return new Map(await Promise.all(read));
}
