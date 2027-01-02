'use client';

import type { JSX } from 'react';
import { RECEIPT as R, TILE } from './add-copy';
import * as S from './add-styles';
import { isBlank, nameOfNew } from './adding';
import { AddonIcon } from '../../_addons/AddonIcon';
import { useAddonOf } from '../../_addons/LessonAddons';
import { aboutFile } from '../../_lesson-file/file-copy';
import { LessonIcon } from './ChooseStep';
import { PARTS_COPY as P } from './parts/parts-copy';
import type { CourseParts } from './parts/useCourseParts';
import {
  addonIdOf,
  isFilled,
  isLinked,
  opensTool,
  TO_PRACTICE,
  type Choice,
  type Tiled,
} from './choices';
import type { AddForm } from './useAddForm';
import type { AddTool } from './useAddTool';
import type { DirectState } from './useDirectLessons';
import type { FilledLessons } from './useFilled';
import type { LibraryPackage } from './useLibraryPackage';
import type { NewFile } from './useNewFile';
import type { Picking } from './usePicking';

interface ReceiptProps {
  choice: Choice | null;
  form: AddForm;
  picking: Picking;
  direct: DirectState;
  tool: AddTool;
  file: NewFile;
  parts: CourseParts;
  library: LibraryPackage;
  filled: FilledLessons;
  /** The module it goes to. */
  into: string;
  /** Why nothing more fits, or null. */
  limit: string | null;
}

interface About {
  what: string;
  where: string;
}

const aboutPackage = ({ target }: LibraryPackage, into: string): About => ({
  what: target ? R.libraryPackage : R.package,
  where: R.place(R.allLessons, into),
});

/** An add-on is called by its name, and any other tool by what it is. */
const whatOf = (choice: Choice | null, { toolName = R.tool }: AddTool): string =>
  choice === 'tool' ? R.tool : toolName;

/** Of a step that adds one lesson. */
function aboutLesson({ choice, form, tool, file, library, into }: ReceiptProps): About {
  if (choice === 'package') {
    return aboutPackage(library, into);
  }
  if (choice === 'file') {
    return { what: file.file ? aboutFile(file.file) : R.file, where: R.place(file.title, into) };
  }
  if (opensTool(choice) && tool.view?.kind === 'list') {
    return { what: whatOf(choice, tool), where: R.place(tool.name, into) };
  }
  if (form.isUpload && choice === 'video') {
    return { what: R.upload, where: R.place('', into) };
  }
  if (isLinked(choice)) {
    return { what: R.of(choice, form.format), where: R.place(nameOfNew(form.values), into) };
  }
  return { what: '', where: '' };
}

/** Modules stay modules, and single lessons go in the module that was opened. */
function aboutParts({ parts: { ticked, count }, into }: ReceiptProps): About {
  if (count === 0) {
    return { what: P.choose, where: '' };
  }
  const lessons = ticked.modules.length > 0 ? P.mixed(into) : P.only(into);
  return {
    what: R.chosen(count),
    where: ticked.lessons.length > 0 ? lessons : P.atTheEnd,
  };
}

/** What is about to be added, and where. */
function about(props: ReceiptProps): About {
  const { choice, picking, direct, into } = props;
  if (choice === null) {
    return { what: into, where: direct.review ? '' : 'What you add belongs to this course only' };
  }
  if (choice === 'course') {
    return aboutParts(props);
  }
  if (choice === 'library') {
    const { chosen } = picking;
    return chosen.length > 0
      ? { what: R.chosen(chosen.length), where: chosen.map(({ title }) => title).join(', ') }
      : { what: R.choose, where: R.place('', into) };
  }
  if (isFilled(choice)) {
    const filled = props.filled[choice];
    // A poll without a name is called by its question.
    const title = 'name' in filled ? filled.name : filled.values.title.trim();
    return { what: TILE[choice].name, where: R.place(title, into) };
  }
  return aboutLesson(props);
}

const isTiled = (choice: Choice | null): choice is Tiled =>
  choice !== null && !opensTool(choice) && choice !== 'library' && choice !== 'course';

const isPractice = (choice: Choice | null): boolean =>
  TO_PRACTICE.some((practice) => practice === choice);

/** Whether something of the next one is there already. */
function isTypingIn({ choice, form, file, tool, filled }: ReceiptProps): boolean {
  if (isFilled(choice)) {
    return filled[choice].isTyped;
  }
  if (choice === 'file') {
    return file.upload.stage.kind !== 'choosing';
  }
  return opensTool(choice) ? tool.isTyped : isLinked(choice) && !isBlank(form.values);
}

/** What the last press did, while there is nothing new to tell about. */
function saidOf(props: ReceiptProps): string {
  const { choice, form, picking, limit } = props;
  if (choice === 'library' && picking.chosen.length > 0) {
    return limit ?? (picking.overLimit ? R.overLimit(picking.room) : '');
  }
  const isChoosing = choice === 'course' && props.parts.count > 0;
  return limit ?? (isChoosing || isTypingIn(props) ? '' : (form.added.at(-1) ?? ''));
}

function Sign({ choice }: Pick<ReceiptProps, 'choice'>): JSX.Element | null {
  const addon = useAddonOf(addonIdOf(choice));
  if (!opensTool(choice) && !isTiled(choice)) {
    return null;
  }
  return (
    <S.Round data-sign data-tone={isPractice(choice) ? 'gold' : undefined}>
      {isTiled(choice) ? <LessonIcon kind={choice} /> : <AddonIcon addon={addon} />}
    </S.Round>
  );
}

/** The start of the bottom bar: what is added and where, or what just was. */
export function Receipt(props: ReceiptProps): JSX.Element {
  const { choice } = props;
  const { what, where } = about(props);
  const said = saidOf(props);
  return (
    <S.Receipt>
      {what ? <Sign choice={choice} /> : null}
      <div>
        {what ? <S.What>{what}</S.What> : null}
        {said ? null : <S.Where>{where}</S.Where>}
        <S.Where role="status">{said}</S.Where>
      </div>
    </S.Receipt>
  );
}
