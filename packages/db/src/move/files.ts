import { sql, type SQL } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';

const FILES = 500;

/** Which file it is. The old LMS is asked with this, and never with a place in its storage. */
export interface MovedFileName {
  of: 'video' | 'scorm' | 'cmi5' | 'file';
  /** The id of the video, of the package or of the uploaded lesson file. */
  id: string;
  /** The `path_key` in the package. A video or a lesson file is one file, and has an empty one. */
  path: string;
}

export interface MovedFile extends MovedFileName {
  /** Where it is in storage: the same place in the old LMS and in the new one. */
  key: string;
  size: number;
  contentType: string;
}

export interface MovedFiles {
  files: MovedFile[];
  /** Pass it on for the next page. Null: this was the last one. */
  next: MovedFileName | null;
}

/** Packages of one upload share its files, which are listed with only one of them. */
const packageFiles = (of: 'scorm' | 'cmi5', organisationId: string): SQL => sql`
  select ${sql.raw(`'${of}'`)}::text as "of", p.id, f.path_key as path,
    p.storage_prefix || f.path as key, f.size, f.content_type
  from ${sql.identifier(`${of}_packages`)} p
    join ${sql.identifier(`${of}_package_files`)} f on f.package_id = p.id
  where p.organisation_id = ${organisationId}
    and not exists (select 1 from ${sql.identifier(`${of}_packages`)} earlier
      where earlier.organisation_id = p.organisation_id
        and earlier.storage_prefix = p.storage_prefix and earlier.id < p.id)`;

/** Every file of one company. What is still being uploaded has none yet. */
const filesOf = (organisationId: string): SQL => sql`(
  select 'video'::text as "of", id, ''::text as path, storage_key as key, byte_size as size,
    content_type
  from videos where organisation_id = ${organisationId} and state = 'ready'
  union all select 'file'::text, id, ''::text, storage_key, byte_size, content_type
  from lesson_files where organisation_id = ${organisationId} and state = 'ready'
  union all ${packageFiles('scorm', organisationId)}
  union all ${packageFiles('cmi5', organisationId)}
) as file`;

/** A size is far below what a number holds exactly, but Postgres hands it over as text. */
type Found = Omit<MovedFile, 'size'> & { size: string };

const COLUMNS = sql`"of", id::text as id, path, key, size::text as size,
  content_type as "contentType"`;

const fileOf = (found: Found): MovedFile => ({ ...found, size: Number(found.size) });

const nameOf = ({ of, id, path }: MovedFile): MovedFileName => ({ of, id, path });

/** One page of one company's files. The company has to be the one the server found. */
export async function readMovedFiles(
  db: Database,
  organisationId: string,
  after: MovedFileName | null = null,
): Promise<MovedFiles> {
  const rest = after
    ? sql`where ("of", id, path) > (${after.of}, ${after.id}::uuid, ${after.path})`
    : sql``;
  const found = await rowsOf<Found>(
    db,
    sql`select ${COLUMNS} from ${filesOf(organisationId)} ${rest}
      order by "of", file.id, path limit ${FILES}`,
  );
  const files = found.map(fileOf);
  return { files, next: files.length === FILES ? nameOf(files[FILES - 1]) : null };
}

/** One file of the company, or undefined when it has none by that name. */
export async function findMovedFile(
  db: Database,
  organisationId: string,
  { of, id, path }: MovedFileName,
): Promise<MovedFile | undefined> {
  const [found] = await rowsOf<Found>(
    db,
    sql`select ${COLUMNS} from ${filesOf(organisationId)}
      where "of" = ${of} and id = ${id}::uuid and path = ${path}`,
  );
  return found && fileOf(found);
}

const ONE_FILE = { video: 'videos', file: 'lesson_files' } as const;

/** What a person calls a file: the name of the one they uploaded, or the package it is in. */
export async function titleOfMovedFile(
  db: Database,
  organisationId: string,
  { of, id, path }: MovedFileName,
): Promise<string> {
  const source =
    of === 'video' || of === 'file'
      ? sql`select file_name as title from ${sql.identifier(ONE_FILE[of])}`
      : sql`select title from ${sql.identifier(`${of}_packages`)}`;
  const [found] = await rowsOf<{ title: string }>(
    db,
    sql`${source} where organisation_id = ${organisationId} and id = ${id}::uuid`,
  );
  return [found?.title ?? id, path].filter((part) => part).join(': ');
}

/** What there is to copy: the new LMS checks that it has the room before anything is paused. */
export async function sizeOfMovedFiles(
  db: Database,
  organisationId: string,
): Promise<{ files: number; bytes: number }> {
  const [found] = await rowsOf<{ files: number; bytes: string }>(
    db,
    sql`select count(*)::int as files, coalesce(sum(size), 0)::text as bytes
      from ${filesOf(organisationId)}`,
  );
  return { files: found.files, bytes: Number(found.bytes) };
}
