import { styled } from '@mui/material/styles';
import { ChevronDownIcon, CompactPager, Notice, RowList, Select } from '@open-lms/maker-ui';
import { useEffect, useLayoutEffect, useRef, useState, type JSX, type RefObject } from 'react';
import { clockText } from '../_courses/course-row';
import { Quiet } from './CourseView.styles';
import { GLASS } from './Outline.styles';
import { useCaptionState, useCaptionTrack } from './VideoCaptions';
import { Rule } from './VideoCover.styles';

const PAGE_SIZE = 20;

const Panel = styled('div')(({ theme }) => ({
  ...GLASS,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.sm,
  padding: theme.maker.space.md,
  borderRadius: theme.maker.corner.container,
  color: theme.maker.text.primary,
  // The arrows between its pages are dark in every look, and Room's glass is dark too.
  '[data-learner-theme="studio"] & nav button:not(:disabled)': {
    color: theme.maker.text.primary,
    '&:hover': { backgroundColor: theme.maker.surface.tertiaryHover },
  },
}));

const Rows = styled(RowList)(({ theme }) => ({
  paddingInline: theme.maker.space.xs,
  maxHeight: theme.maker.controlHeight.md * 6,
  overflowY: 'auto',
  scrollPaddingBlock: theme.maker.space.xs,
  '& bdi': { whiteSpace: 'pre-line' },
}));

type Cues = VTTCue[] | 'error' | null;

function useCues(player: HTMLVideoElement, element: HTMLTrackElement): Cues {
  const [cues, setCues] = useCaptionState<Cues>(player, () => null);
  useEffect(() => {
    const loaded = () => setCues(Array.from(element.track.cues ?? []) as VTTCue[]);
    const failed = () => setCues('error');
    element.addEventListener('load', loaded);
    element.addEventListener('error', failed);
    // A track already on screen can have loaded before the transcript was opened.
    if (element.readyState === element.LOADED) {
      loaded();
    } else if (element.readyState === element.ERROR) {
      failed();
    }
    return () => {
      element.removeEventListener('load', loaded);
      element.removeEventListener('error', failed);
    };
  }, [element, setCues]);
  return cues;
}

interface LinesProps {
  player: HTMLVideoElement;
  element: HTMLTrackElement;
}

function transcriptPage(requested: number, count: number) {
  const pages = Math.ceil(count / PAGE_SIZE);
  const page = Math.min(requested, pages);
  return { page, pages, start: (page - 1) * PAGE_SIZE };
}

function useDuration(player: HTMLVideoElement) {
  const [duration, setDuration] = useCaptionState(player, () => player.duration);
  useEffect(() => {
    const refresh = () => setDuration(player.duration);
    player.addEventListener('durationchange', refresh);
    refresh();
    return () => player.removeEventListener('durationchange', refresh);
  }, [player, setDuration]);
  return duration;
}

// Caption files may extend past the recording. Keep their words without seeking to the end.
function cueAction(player: HTMLVideoElement, start: number, duration: number) {
  function onClick() {
    if (start < player.duration) {
      player.currentTime = start;
      player.focus();
    }
  }
  // Until metadata arrives, duration is NaN and the browser would queue the seek.
  return start < duration ? { onClick } : {};
}

function Lines({ player, element }: LinesProps): JSX.Element {
  const cues = useCues(player, element);
  const duration = useDuration(player);
  const [requestedPage, setPage] = useState(1);
  if (cues === null) {
    return <Quiet role="status">Loading transcript...</Quiet>;
  }
  if (cues === 'error') {
    return (
      <Notice role="alert" tone="warning">
        Transcript could not load.
      </Notice>
    );
  }
  if (cues.length === 0) {
    return <Quiet role="status">No transcript lines available.</Quiet>;
  }
  const { page, pages, start } = transcriptPage(requestedPage, cues.length);
  const items = cues.slice(start, start + PAGE_SIZE).map((cue, index) => ({
    key: String(start + index),
    title: <bdi lang={element.srclang}>{cue.getCueAsHTML().textContent}</bdi>,
    value: clockText(cue.startTime),
    ...cueAction(player, cue.startTime, duration),
  }));
  return (
    <>
      {pages > 1 ? (
        <CompactPager
          labels={{ nav: 'Transcript pages' }}
          page={page}
          pages={pages}
          onPageChange={setPage}
        />
      ) : null}
      <Rows key={page} aria-label="Transcript" items={items} />
    </>
  );
}

function OpenTranscript({ player }: { player: HTMLVideoElement }): JSX.Element | null {
  const { tracks, selected, choose } = useCaptionTrack(player);
  if (!selected) {
    return null;
  }
  return (
    <Panel>
      {tracks.length > 1 ? (
        <Select
          aria-label="Transcript language"
          value={selected.srclang}
          options={tracks.map(({ srclang, label }) => ({ value: srclang, label }))}
          onChange={choose}
        />
      ) : null}
      <Lines key={selected.srclang} player={player} element={selected} />
    </Panel>
  );
}

interface TranscriptProps {
  video: RefObject<HTMLVideoElement | null>;
}

export function VideoTranscript({ video }: TranscriptProps): JSX.Element {
  const [player, setPlayer] = useState<HTMLVideoElement | null>(null);
  const rule = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    const details = rule.current;
    const element = video.current;
    return () => {
      if (details?.contains(document.activeElement)) {
        element?.focus({ preventScroll: true });
      }
    };
  }, [video]);
  return (
    <Rule
      ref={rule}
      onToggle={(event) => setPlayer(event.currentTarget.open ? video.current : null)}
    >
      <summary>
        Transcript
        <ChevronDownIcon />
      </summary>
      {player ? <OpenTranscript player={player} /> : null}
    </Rule>
  );
}
