import { renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { auditExampleSet } from '../../../../test/examples';
import { renderMaker } from '../../../../test/render';
import { stubResizeObserver } from '../../../../test/resizeObserver';
import { computedColour } from '../../../../test/colour';
import { NEAR_GOLDS } from '../../../../theme/__tests__/lineColours.data';
import { makerTokens } from '../../../../theme/tokens';
import { MotionPreference } from '../../../../motion/shared/MotionPreference';
import { MakerProvider } from '../../../../theme/MakerProvider';
import { useChartCard } from '../../shared/useChartCard';
import { MINUTES_BY_WEEK, MINUTES_SERIES } from '../../shared/chartExamples.data';
import { LineChartCard } from '../LineChartCard';
import { lineChartCardExamples } from '../LineChartCard.examples';

const PROPS = { title: 'Minutes', data: MINUTES_BY_WEEK, xKey: 'week', series: MINUTES_SERIES };

const card = (extra: Partial<Parameters<typeof LineChartCard>[0]> = {}) => (
  <LineChartCard
    title="Minutes by week"
    data={MINUTES_BY_WEEK}
    xKey="week"
    xLabel="Week"
    series={MINUTES_SERIES}
    formatValue={(n) => n.toLocaleString('en-US')}
    {...extra}
  />
);

describe('LineChartCard', () => {
  beforeEach(() => stubResizeObserver(600));
  afterEach(() => vi.unstubAllGlobals());

  it('draws one line per series in Maker palette colours', () => {
    const { container } = renderMaker(card());
    const lines = container.querySelectorAll('.recharts-line-curve');
    expect(lines).toHaveLength(2);
    const strokes = [...lines].map((l) => computedColour(l.getAttribute('stroke') ?? ''));
    expect(strokes).toEqual([
      computedColour(makerTokens.teal['600']),
      computedColour(makerTokens.gold['600']),
    ]);
  });

  it('cuts a surface that is still as wide as the card was before', () => {
    const { container } = renderMaker(card());
    const surface = container.querySelector('.recharts-wrapper')!;
    expect(getComputedStyle(surface.parentElement!).overflowX).toBe('clip');
  });

  it('dashes a line, and its legend, when its colour looks like the one before', () => {
    const [first, second] = MINUTES_SERIES;
    const series = [
      { ...first!, color: NEAR_GOLDS[0] },
      { ...second!, color: NEAR_GOLDS[1] },
    ];
    // While a line is being drawn its dashes are those of the motion, so there is none here.
    const { container } = renderMaker(
      <MotionPreference reducedMotion>{card({ series })}</MotionPreference>,
    );
    const lines = [...container.querySelectorAll('.recharts-line-curve')];
    expect(lines[0]!.getAttribute('stroke-dasharray')).toBeNull();
    expect(lines[1]!.getAttribute('stroke-dasharray')).toBe('6 4');
    const marks = [...container.querySelectorAll<HTMLElement>('[data-chart-legend] [aria-hidden]')];
    expect(marks.map((mark) => mark.style.background !== '')).toEqual([true, false]);
  });

  it('draws a muted line grey and dashed, and its legend names it by the same dashes', () => {
    const [first, second] = MINUTES_SERIES;
    const { container } = renderMaker(
      <MotionPreference reducedMotion>
        {card({ series: [first!, { ...second!, muted: true }] })}
      </MotionPreference>,
    );
    const [whole, muted] = [...container.querySelectorAll('.recharts-line-curve')];
    expect(whole!.getAttribute('stroke-dasharray')).toBeNull();
    expect(muted!.getAttribute('stroke-dasharray')).toBe('6 4');
    expect(computedColour(muted!.getAttribute('stroke') ?? '')).toBe(
      computedColour(makerTokens.stone['500']),
    );
    const mark = [...container.querySelectorAll('[data-chart-legend] li')].at(-1)!;
    expect(mark.textContent).toBe(second!.label);
    // Two dashes, not a filled square: told apart without its colour.
    expect(mark.querySelector<HTMLElement>('[aria-hidden]')!.style.background).toBe('');
  });

  it('lists every point in the data table, unknowns as a dash', () => {
    renderMaker(card());
    expect(screen.getByRole('columnheader', { name: 'Practice' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /W1/ })).toHaveTextContent('1,820');
    expect(screen.getByRole('row', { name: /W6/ })).toHaveTextContent('—');
  });

  it('has no ticks between whole numbers when the values are counts', () => {
    const data = [
      { week: 'W1', practice: 0, roleplay: 1 },
      { week: 'W2', practice: 3, roleplay: 2 },
    ];
    const ticksOf = (wholeNumbers: boolean) => {
      const { container, unmount } = renderMaker(card({ data, wholeNumbers, formatValue: String }));
      const ticks = [
        ...container.querySelectorAll('.recharts-yAxis .recharts-cartesian-axis-tick'),
      ];
      const values = ticks.map((tick) => Number(tick.textContent));
      unmount();
      return values;
    };
    expect(ticksOf(false).every(Number.isInteger)).toBe(false);
    expect(ticksOf(true).length).toBeGreaterThan(1);
    expect(ticksOf(true).every(Number.isInteger)).toBe(true);
  });

  it('shows the legend for two series', () => {
    renderMaker(card());
    expect(screen.getAllByText('Role-play').length).toBeGreaterThan(0);
  });

  it.each([
    { reduced: false, animate: true },
    { reduced: true, animate: false },
  ])('animates unless motion is reduced (reduced: $reduced)', ({ reduced, animate }) => {
    const { result } = renderHook(() => useChartCard(PROPS), {
      wrapper: ({ children }) => (
        <MakerProvider>
          <MotionPreference reducedMotion={reduced}>{children}</MotionPreference>
        </MakerProvider>
      ),
    });
    expect(result.current.animate).toBe(animate);
  });

  it('shows the empty state when every value is unknown', () => {
    renderMaker(card({ data: [{ week: 'W1', practice: null, roleplay: null }] }));
    expect(screen.getByText('No data for this range')).toBeInTheDocument();
  });

  it('examples sit in the Data group with no serious axe violations', async () => {
    expect(lineChartCardExamples.group).toBe('Data');
    expect(await auditExampleSet(lineChartCardExamples)).toEqual([]);
  });
});

describe('LineChartCard labels', () => {
  beforeEach(() => stubResizeObserver(600));
  afterEach(() => vi.unstubAllGlobals());

  it('passes labels through to the frame', () => {
    renderMaker(card({ labels: { showData: 'Ver datos' } }));
    expect(screen.getByRole('button', { name: 'Ver datos' })).toBeInTheDocument();
  });
});
