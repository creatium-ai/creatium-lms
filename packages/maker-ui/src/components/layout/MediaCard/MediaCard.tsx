import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardMedia from '@mui/material/CardMedia';
import type { JSX, ReactNode } from 'react';
import type { SxProps, Theme } from '@mui/material/styles';
import { hasNode } from '../../internal';
import { skinSx } from '../../internal/skin';
import type { SkinPart } from '../../../theme/skin';
import {
  CARD,
  CardBar,
  CardFoot,
  CardLabel,
  CardMeta,
  CardName,
  CardRow,
  FILL_CARD,
  PICTURE,
  ProgressTrack,
} from './MediaCard.styles';
import type { MediaCardProps } from './MediaCard.types';

const dressed = (own: object, part: SkinPart): SxProps<Theme> =>
  [own, (theme: Theme) => skinSx(theme, part)] as SxProps<Theme>;
const INNER = dressed(FILL_CARD, 'mediaInner');

const percent = (value: number): string => `${Math.min(1, Math.max(0, value)) * 100}%`;

type ActionProps = Pick<MediaCardProps, 'href' | 'onClick' | 'linkComponent'> & {
  children: ReactNode;
};

/** The card's content as a link with `href`, a button with `onClick`, else as it is. */
function CardAction({ href, onClick, linkComponent, children }: ActionProps): JSX.Element {
  if (href !== undefined) {
    return (
      <CardActionArea sx={INNER} component={linkComponent ?? 'a'} href={href} onClick={onClick}>
        {children}
      </CardActionArea>
    );
  }
  return onClick ? (
    <CardActionArea sx={INNER} onClick={onClick}>
      {children}
    </CardActionArea>
  ) : (
    <Box sx={INNER}>{children}</Box>
  );
}

function Bar({ progress }: { progress: number | null }): JSX.Element {
  return (
    <CardBar>
      <ProgressTrack aria-hidden="true" data-empty={progress === null || undefined}>
        {progress === null ? null : <i style={{ width: percent(progress) }} />}
      </ProgressTrack>
    </CardBar>
  );
}

type DetailsProps = Pick<MediaCardProps, 'label' | 'meta' | 'note' | 'progress'>;

/** The label and the meta line across from each other; nothing when there is neither. */
function LabelRow({ label, meta }: Pick<DetailsProps, 'label' | 'meta'>): JSX.Element | null {
  const both = hasNode(label) && hasNode(meta);
  if (!hasNode(label) && !hasNode(meta)) {
    return null;
  }
  return (
    <CardRow>
      {hasNode(label) ? <CardLabel>{label}</CardLabel> : null}
      {both ? ' ' : null}
      {hasNode(meta) ? <CardMeta>{meta}</CardMeta> : null}
    </CardRow>
  );
}

/** What the card says of the thing, at the foot of the card under a hairline. */
function Details({ label, meta, note, progress }: DetailsProps): JSX.Element | null {
  if (!hasNode(label) && !hasNode(meta) && !hasNode(note) && progress === undefined) {
    return null;
  }
  return (
    <CardFoot>
      <LabelRow label={label} meta={meta} />
      {hasNode(note) ? <CardMeta>{note}</CardMeta> : null}
      {progress === undefined ? null : <Bar progress={progress} />}
    </CardFoot>
  );
}

/** The title, of at most so many lines when it is given a number of them. */
function Name({ title, lines }: { title: ReactNode; lines: number | undefined }): JSX.Element {
  if (lines === undefined) {
    return <CardName>{title}</CardName>;
  }
  const tip = typeof title === 'string' ? title : undefined;
  return (
    <CardName data-cut="" style={{ WebkitLineClamp: lines }} title={tip}>
      {title}
    </CardName>
  );
}

/** Maker card with a picture, a title, a meta line and a progress bar; a link or a button. */
export function MediaCard(props: MediaCardProps): JSX.Element {
  const { image, title, titleLines, href, onClick, linkComponent, ...rest } = props;
  const { label, meta, note, progress, ...card } = rest;
  return (
    <Card sx={dressed(CARD, 'mediaCard')} {...card}>
      <CardAction href={href} onClick={onClick} linkComponent={linkComponent}>
        <CardMedia component="img" image={image} alt="" sx={dressed(PICTURE, 'mediaPicture')} />
        <Name title={title} lines={titleLines} />
        <Details label={label} meta={meta} note={note} progress={progress} />
      </CardAction>
    </Card>
  );
}
