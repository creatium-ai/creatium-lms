import { useTakesPackages } from '../_package/PackagesStatus';
import type { PackageAsk, Packing } from '../_write/packing';
import { itemAt } from './changes';
import type { Draft } from './draft';
import { PackInPage } from './PackInPage';
import type { Editor } from './useEditor';
import type { PackageHost } from './usePackageItem';

interface PackingProps {
  draft: Draft;
  editor: Editor;
  packages: PackageHost;
  /** Of the lesson, which is there once it has words. */
  itemKey: string;
}

/** One that people opened as a page alone stays one. */
export function usePacking({ draft, editor, packages, itemKey }: PackingProps): Packing {
  const takesPackages = useTakesPackages();
  const item = itemAt(draft, itemKey);
  const has = item?.content.kind === 'scorm';
  const canAdd = takesPackages && (has || item?.started !== true);
  const ask = (asked: PackageAsk) =>
    item ? <PackInPage {...{ draft, item, editor, packages }} {...asked} /> : null;
  return { has, ...(canAdd ? { ask } : {}) };
}
