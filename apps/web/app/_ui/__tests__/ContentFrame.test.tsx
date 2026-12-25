import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { EmbedFrame } from '../../(learner)/_course/EmbedPlayer.styles';
import { Video } from '../../(learner)/_course/Video.styles';
import { Frame } from '../../(learner)/_practice/Practice.styles';

afterEach(cleanup);

it('keeps interactive lessons fluid beyond the old tablet height cap', () => {
  renderInTheme(
    <>
      <EmbedFrame title="Lesson" />
      <Frame title="Practice" />
    </>,
  );
  for (const title of ['Lesson', 'Practice']) {
    const style = getComputedStyle(screen.getByTitle(title));
    expect(style.width).toBe('100%');
    expect(style.height).toContain('var(--covered-bottom');
    expect(style.height).not.toContain('760px');
  }
});

it('fits a linked video and an uploaded video in the same landscape bounds', () => {
  renderInTheme(
    <>
      <EmbedFrame title="Link" data-wide="" />
      <Video title="Upload" />
    </>,
  );
  for (const title of ['Link', 'Upload']) {
    const style = getComputedStyle(screen.getByTitle(title));
    expect(style.aspectRatio.replaceAll(' ', '')).toBe('16/9');
    expect(style.maxWidth).toContain('var(--covered-bottom');
    expect(['0', '0px']).toContain(style.minWidth);
  }
});
