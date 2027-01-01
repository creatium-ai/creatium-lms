import { type Readable } from 'node:stream';
import { ApiError } from '../../errors.js';
import { type ObjectStore } from '../../storage/object-store.js';
import { DEFAULT_LIMITS, type PackageLimits } from './limits.js';
import { MAX_BYTES_PER_CHARACTER, manifestText, manifestTooLarge } from './manifest-text.js';
import { PackageRefused, refuse } from './problems.js';
import { type StoredFile, storeFiles } from './store-files.js';
import { listZip, type ZipListing } from './zip.js';

/** What every manifest gives: the file the content starts from, or null when it is not in here. */
export interface Launchable {
  launchFile: string | null;
  /** Those of its other lessons, when it has more than one. */
  otherLaunchFiles?: readonly string[];
  /** Every page of the menu, when it is a content package. */
  menuFiles?: readonly string[];
}

/** The files of a package that are read as text. */
export interface PackageText {
  names: ReadonlySet<string>;
  /** Undefined when it is not there, or longer than `maxBytes`. */
  text: (name: string, maxBytes: number) => Promise<string | undefined>;
}

/** The file that describes a package of one kind, and how to read it. */
export interface PackageManifest<L extends Launchable> {
  name: string;
  read: (xml: string, limits: PackageLimits) => L;
  /** Another way to describe such a package, read when the file above is not there. */
  other?: { name: string; read: (pack: PackageText, limits: PackageLimits) => Promise<L> };
}

/** A package that passed every check on its archive and manifest. */
export interface FoundPackage<L extends Launchable> {
  launch: L;
  fileCount: number;
  /** Bytes of all its files. */
  totalBytes: number;
}

export interface ImportRequest<L extends Launchable> {
  /** The uploaded zip, already on disk and within the upload size limit. */
  zipPath: string;
  manifest: PackageManifest<L>;
  store: ObjectStore;
  /** Where the files go, ending in `/`; see `packagePrefix`. */
  prefix: string;
  limits?: PackageLimits;
  /** Check what is in it before writing any files to storage. */
  beforeStore?: (found: FoundPackage<L>) => Promise<void>;
  /** Extends the time to store files, or throws if the sweep may have taken them. */
  renew?: () => Promise<void>;
  /** Told when files stored before a failure could not be removed again. */
  onLeftover?: (err: unknown) => void;
}

export interface ImportedPackage<L extends Launchable> {
  launch: L;
  files: StoredFile[];
  /** Bytes of all stored files. */
  totalBytes: number;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `<kind>/<organisation>/<course>/<package>/`: one course's packages share a prefix. */
export function packagePrefix(
  kind: 'scorm' | 'cmi5',
  organisationId: string,
  courseId: string,
  packageId: string,
): string {
  for (const id of [organisationId, courseId, packageId]) {
    if (!GUID.test(id)) {
      throw new Error('a package prefix is built from ids only');
    }
  }
  return `${kind}/${organisationId}/${courseId}/${packageId}/`.toLowerCase();
}

/** The files of a package by name: in its zip, or in storage. */
interface NamedFiles<F extends { name: string; size: number }> {
  files: readonly F[];
  open(file: F): Readable;
}

async function bytesOf(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

function textOf<F extends { name: string; size: number }>(listing: NamedFiles<F>): PackageText {
  const files = new Map(listing.files.map((file) => [file.name, file]));
  return {
    names: new Set(files.keys()),
    text: async (name, maxBytes) => {
      const file = files.get(name);
      return file && file.size <= maxBytes
        ? manifestText(await bytesOf(listing.open(file)), name)
        : undefined;
    },
  };
}

export async function readManifest<L extends Launchable, F extends { name: string; size: number }>(
  { name, read, other }: PackageManifest<L>,
  listing: NamedFiles<F>,
  limits: PackageLimits,
): Promise<L> {
  const file = listing.files.find((candidate) => candidate.name === name);
  if (!file && other && listing.files.some((candidate) => candidate.name === other.name)) {
    return other.read(textOf(listing), limits);
  }
  if (!file) {
    return refuse('no_manifest', `The package has no ${name} at its top level`);
  }
  // Checked before reading, so a huge manifest is never held in memory.
  if (file.size > limits.maxManifestLength * MAX_BYTES_PER_CHARACTER) {
    manifestTooLarge(name, limits.maxManifestLength);
  }
  return read(manifestText(await bytesOf(listing.open(file)), name), limits);
}

async function storeOrRemove<L extends Launchable>(
  { store, prefix, renew, onLeftover }: ImportRequest<L>,
  listing: ZipListing,
): Promise<StoredFile[]> {
  try {
    return await storeFiles(listing, store, prefix, renew);
  } catch (err) {
    // The failure that matters is the first one, so a failed clean-up is only reported.
    await store.deletePrefix(prefix).catch((leftover: unknown) => onLeftover?.(leftover));
    const told = err instanceof PackageRefused || err instanceof ApiError;
    throw told ? err : new Error('storing failed', { cause: err });
  }
}

/** Checks what a listed package starts from. Nothing of it but the manifest is read. */
export async function checkPackage<L extends Launchable>(
  manifest: PackageManifest<L>,
  listing: ZipListing,
  limits: PackageLimits,
): Promise<FoundPackage<L>> {
  const launch = await readManifest(manifest, listing, limits);
  const names = new Set(listing.files.map(({ name }) => name));
  const { otherLaunchFiles = [], menuFiles = [] } = launch;
  const starts = [launch.launchFile, ...otherLaunchFiles, ...menuFiles];
  if (starts.some((file) => file !== null && !names.has(file))) {
    refuse('launch_file_missing', 'The file the content starts from is not in the package');
  }
  const totalBytes = listing.files.reduce((total, file) => total + file.size, 0);
  return { launch, fileCount: listing.files.length, totalBytes };
}

/**
 * Checks an uploaded package and unpacks it into storage. Nothing is stored unless every
 * check on the archive and its manifest passes; if a file turns out damaged or storing fails
 * part way, what was stored is removed again.
 */
export async function importPackage<L extends Launchable>(
  request: ImportRequest<L>,
): Promise<ImportedPackage<L>> {
  const limits = request.limits ?? DEFAULT_LIMITS;
  const listing = await listZip(request.zipPath, limits);
  const found = await checkPackage(request.manifest, listing, limits);
  await request.beforeStore?.(found);
  const files = await storeOrRemove(request, listing);
  return { launch: found.launch, files, totalBytes: found.totalBytes };
}
