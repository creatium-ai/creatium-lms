'use client';

import { Menu, type MenuEntry } from '@open-lms/maker-ui';
import type { ComponentProps, JSX } from 'react';
import { fileShownOf } from '../../../../_api/lesson-file';
import { FILE_COPY } from '../_lesson-file/file-copy';
import { openFile } from '../_lesson-file/open-file';
import { AddonIcon } from '../_addons/AddonIcon';
import { useAddonOf } from '../_addons/LessonAddons';
import { itemLabel } from '../_copy/courses';
import { readableTime } from '../_course/facts';
import { LIBRARY_COPY } from '../_library/copy';
import type { KindIcon } from '../_outline/KindIcon';
import { Between, KindTile } from '../_outline/outline-styles';
import { useTakesPackages } from '../_package/PackagesStatus';
import { UPLOAD_COPY } from '../_upload/upload-copy';
import { isPackage, isUploadedVideo, pageOf, type DraftItem, type DraftModule } from './draft';
import type { Drag, Mark } from './drop';
import { EDITOR_COPY as C } from './editor-copy';
import * as S from './editor-styles';
import { Grip } from './Grip';
import { addressName } from './item-form';
import { OpeningLine } from './OpeningLine';
import type { Dragging } from './useDrag';
import type { Editor } from './useEditor';

/** What a row and its module both need. */
export interface RowProps {
  editor: Editor;
  start: Dragging['start'];
  drag: Drag | null;
  mark: Mark | null;
  /** Whether there is another module to move an item to. */
  hasOthers: boolean;
  /** While it is being saved, what was sent stays as it is. */
  busy: boolean;
}

/** How far what is dragged has moved, or nothing for a row that stays. */
export const liftOf = (drag: Drag | null, key: string) =>
  drag?.key === key
    ? { 'data-lifted': true, style: { transform: `translateY(${drag.shift}px)` } }
    : {};
export const dropOf = (mark: Mark | null, key: string) =>
  mark?.key === key ? { 'data-drop': mark.side } : {};

function lengthOf({ content }: DraftItem): string {
  if (content.kind !== 'video') {
    return '';
  }
  return content.durationSeconds === null ? C.noLength : readableTime(content.durationSeconds);
}

/** The site it is on. An item without a title of its own is called by its address already. */
function siteOf({ title, content }: DraftItem): string {
  const site =
    'url' in content && content.url !== null ? (addressName(content.url).split('/')[0] ?? '') : '';
  return title.startsWith(site) ? '' : site;
}

/** What is said about it: the length of a video, and its description or where it is. */
const aboutItem = (item: DraftItem): string =>
  [lengthOf(item), item.description ?? siteOf(item)].filter(Boolean).join(' · ');

/** The sign of a link that is more than a page, or of the type itself. */
const signOf = ({ content }: DraftItem): ComponentProps<typeof KindIcon>['kind'] =>
  ('activity' in content && content.activity) || content.kind;

/** The tool it opens. One checked as an assessment is called that, whoever made the tool. */
const toolOf = ({ content }: DraftItem): string | undefined =>
  content.kind === 'lti' && !content.activity ? content.toolId : undefined;

const typeOf = ({ content }: DraftItem): string =>
  isUploadedVideo(content)
    ? LIBRARY_COPY.uploaded
    : itemLabel({ ...content, ...fileShownOf(content) });

/** What the menu calls putting another file in its place, or null where that cannot be done. */
function replaceLabel({ content, id }: DraftItem, takesPackages: boolean): string | null {
  if (content.kind === 'file') {
    return content.more?.length ? null : FILE_COPY.replace;
  }
  if (isUploadedVideo(content)) {
    // One just picked from the library is no lesson yet to upload to.
    return id === null ? null : UPLOAD_COPY.replace;
  }
  return takesPackages && isPackage(content) ? C.replace : null;
}

/** What the menu of a lesson or a module calls taking it out of sight, or bringing it back. */
export const hideEntry = (
  hidden: boolean | undefined,
  set: (hidden: boolean) => void,
): MenuEntry => ({
  id: 'hide',
  label: hidden ? C.show : C.hide,
  onSelect: () => set(!hidden),
});

interface ItemRowProps extends RowProps {
  item: DraftItem;
  module: DraftModule;
}

/** For a file: looking at it, and more of them. Several have a dialog of their own for all that. */
function fileEntries({ key, content }: DraftItem, { ask }: Editor): MenuEntry[] {
  if (content.kind !== 'file') {
    return [];
  }
  const { file, more = [] } = content;
  const askFiles = () => ask({ kind: 'files', key });
  return more.length > 0
    ? [{ id: 'files', label: FILE_COPY.changeFiles, onSelect: askFiles }]
    : [
        { id: 'open', label: FILE_COPY.open, onSelect: () => openFile(file.fileId) },
        { id: 'files', label: FILE_COPY.addMore, onSelect: askFiles },
      ];
}

/** For what came from an upload: another one in its place. */
function uploadEntries(item: DraftItem, takesPackages: boolean, editor: Editor): MenuEntry[] {
  const askReplace = () => editor.ask({ kind: 'replace', key: item.key });
  const label = replaceLabel(item, takesPackages);
  const replace = label ? [{ id: 'replace', label, onSelect: askReplace }] : [];
  return [...fileEntries(item, editor), ...replace];
}

function editEntries(item: DraftItem, module: DraftModule, editor: Editor): MenuEntry[] {
  const fields = () => editor.ask({ kind: 'change', key: item.key });
  const change = { id: 'change', label: C.change, onSelect: fields };
  if (!pageOf(item.content)) {
    return [change];
  }
  return [
    { ...change, onSelect: () => editor.write(module.key, item) },
    { id: 'fields', label: 'Lesson settings', onSelect: fields },
  ];
}

function entriesOf(
  { item, module, editor, hasOthers }: ItemRowProps,
  takesPackages: boolean,
): MenuEntry[] {
  const at = module.items.indexOf(item);
  const move = (index: number) => editor.moveItem(item, { moduleKey: module.key, index });
  const uploaded = uploadEntries(item, takesPackages, editor);
  const isLast = at === module.items.length - 1;
  return [
    ...editEntries(item, module, editor),
    ...uploaded,
    { kind: 'divider', id: 'moving' },
    { id: 'up', label: C.up, disabled: at === 0, onSelect: () => move(at - 1) },
    { id: 'down', label: C.down, disabled: isLast, onSelect: () => move(at + 1) },
    {
      id: 'elsewhere',
      label: C.elsewhere,
      disabled: !hasOthers,
      onSelect: () => editor.ask({ kind: 'move', key: item.key }),
    },
    { kind: 'divider', id: 'removing' },
    {
      id: 'text',
      label: C.textAbove(Boolean(item.textAbove)),
      onSelect: () => editor.askText('item', item.key),
    },
    hideEntry(item.hidden, (hidden) => editor.startHideItem(item, module, hidden)),
    {
      id: 'remove',
      label: C.remove,
      danger: true,
      onSelect: () => editor.startRemoveItem(item),
    },
  ];
}

/** Under its name: whether learners see it, what it is, and what is said about it. */
function About({ item, type }: { item: DraftItem; type: string }): JSX.Element {
  const about = aboutItem(item);
  return (
    <S.Soft>
      {item.hidden && (
        <>
          <span>{C.hidden}</span> &middot;{' '}
        </>
      )}
      {type}
      {item.optional && (
        <>
          {' '}
          &middot; <span>Optional</span>
        </>
      )}
      <OpeningLine opens={item.opens} before={' \u00b7 '} />
      {about && <S.Description> &middot; {about}</S.Description>}
    </S.Soft>
  );
}

/** One item of a module, with everything that can be done with it in its menu. */
export function ItemRow(props: ItemRowProps): JSX.Element {
  const { item, module, start, drag, mark, busy } = props;
  const entries = entriesOf(props, useTakesPackages());
  const addon = useAddonOf(toolOf(item));
  return (
    <>
      {item.textAbove && <Between>{item.textAbove}</Between>}
      <S.Item data-item={item.key} {...liftOf(drag, item.key)} {...dropOf(mark, item.key)}>
        <Grip of="item" onGrab={(event) => start(event, { of: 'item', key: item.key })} />
        <KindTile>
          <AddonIcon addon={addon} kind={signOf(item)} />
        </KindTile>
        <S.ItemText>
          <S.ItemName data-quiet={item.hidden || module.hidden || undefined}>
            {item.title}
          </S.ItemName>
          <About item={item} type={addon?.name ?? typeOf(item)} />
          {item.package?.prerequisiteNote ? <S.Soft>{item.package.prerequisiteNote}</S.Soft> : null}
        </S.ItemText>
        <span data-menu={item.key}>
          <Menu label={C.itemActions(item.title)} items={entries} disabled={busy} />
        </span>
      </S.Item>
    </>
  );
}
