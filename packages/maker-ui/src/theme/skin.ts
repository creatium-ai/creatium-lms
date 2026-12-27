import type { CSSObject, Theme } from '@mui/material/styles';

/** The parts of the shared components an app may dress its own way. */
export type SkinPart =
  | 'avatar'
  | 'button'
  | 'dialog'
  | 'dialogFoot'
  | 'drawer'
  | 'empty'
  | 'emptyIcon'
  | 'emptyTitle'
  | 'field'
  | 'lozenge'
  | 'mediaBar'
  | 'mediaCard'
  | 'mediaFoot'
  | 'mediaInner'
  | 'mediaLabel'
  | 'mediaName'
  | 'mediaPicture'
  | 'mediaRow'
  | 'navLink'
  | 'navTile'
  | 'meter'
  | 'notice'
  | 'overlayTitle'
  | 'pageActions'
  | 'pageHead'
  | 'pageHeader'
  | 'pageLead'
  | 'pageText'
  | 'pageTitle'
  | 'panel'
  | 'phoneTab'
  | 'phoneTabs'
  | 'rail'
  | 'rowTile'
  | 'scrim'
  | 'sectionCardTitle'
  | 'select'
  | 'shell'
  | 'shellMain'
  | 'tab'
  | 'table'
  | 'tableCell'
  | 'tableHead'
  | 'tabs'
  | 'textArea'
  | 'toggle'
  | 'toggleOption'
  | 'topbar'
  | 'topbarTitle';

/** Styles for a part, laid over its own. `props` are the part's style props, such as a variant. */
export type SkinStyle = (theme: Theme, props: Readonly<Record<string, unknown>>) => CSSObject;

/**
 * An app's own look for the shared components, set as `maker.skin` in its theme. A theme without
 * one draws every component as it is, so one app can differ from another that shares them.
 */
export type MakerSkin = Readonly<Partial<Record<SkinPart, SkinStyle>>>;
