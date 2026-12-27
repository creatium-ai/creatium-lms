import { describe, expect, it } from 'vitest';
import { joinStretches, MAX_STRETCHES, secondsIn, type Stretch } from '../seen.js';

const LENGTH = 600;

describe('the parts of a video that were seen', () => {
  it.each<[string, Stretch[], Stretch[]]>([
    ['nothing', [], []],
    ['one part', [[10, 20]], [[10, 20]]],
    [
      'the same part twice',
      [
        [10, 20],
        [10, 20],
      ],
      [[10, 20]],
    ],
    [
      'parts that overlap',
      [
        [10, 30],
        [20, 40],
      ],
      [[10, 40]],
    ],
    [
      'a part inside another',
      [
        [10, 40],
        [20, 30],
      ],
      [[10, 40]],
    ],
    [
      'parts that touch',
      [
        [10, 20],
        [20, 30],
      ],
      [[10, 30]],
    ],
    [
      'parts in any order',
      [
        [50, 60],
        [10, 20],
      ],
      [
        [10, 20],
        [50, 60],
      ],
    ],
    [
      'a hole of a moment, as a pause can leave',
      [
        [10, 20],
        [20.6, 30],
      ],
      [[10, 30]],
    ],
    [
      'a hole that was skipped',
      [
        [10, 20],
        [22, 30],
      ],
      [
        [10, 20],
        [22, 30],
      ],
    ],
    ['a start a moment late', [[0.4, 20]], [[0, 20]]],
    ['a part past the end', [[590, 700]], [[590, LENGTH]]],
    ['a part that begins before the start', [[-5, 10]], [[0, 10]]],
    [
      'parts that are not in the video at all',
      [
        [-9, -3],
        [LENGTH, 700],
      ],
      [],
    ],
    ['a part that runs backwards', [[30, 20]], []],
  ])('are joined: %s', (_what, given, joined) => {
    expect(joinStretches(given, LENGTH)).toEqual(joined);
  });

  it('do not change what they were given', () => {
    const given: Stretch[] = [
      [20, 30],
      [10, 20],
    ];
    joinStretches(given, LENGTH);
    expect(given).toEqual([
      [20, 30],
      [10, 20],
    ]);
  });

  it('are as long as each second counted once', () => {
    expect(
      secondsIn(
        joinStretches(
          [
            [0, 100],
            [50, 150],
            [300, 310],
          ],
          LENGTH,
        ),
      ),
    ).toBe(160);
  });
});

describe('more parts than are kept', () => {
  // Every part is 2 s, with a longer hole after each one than after the one before it.
  const many: Stretch[] = [];
  for (let at = 0, hole = 2; many.length < MAX_STRETCHES + 5; at += 2 + hole, hole += 1) {
    many.push([at, at + 2]);
  }
  const kept = joinStretches(many, 86_400);

  it('are joined over the smallest holes, down to the most that is kept', () => {
    expect(kept).toHaveLength(MAX_STRETCHES);
    expect(kept[0]).toEqual([0, many[5]?.[1]]);
    expect(kept.slice(1)).toEqual(many.slice(6));
  });

  it('are not all joined when their holes are alike', () => {
    const alike = Array.from({ length: MAX_STRETCHES + 5 }, (_, at): Stretch => [
      at * 10,
      at * 10 + 5,
    ]);
    expect(joinStretches(alike, 86_400)).toHaveLength(MAX_STRETCHES);
  });

  it('lose nothing that was seen', () => {
    const covered = ([from, to]: Stretch) => kept.some(([a, b]) => a <= from && to <= b);
    expect(many.every(covered)).toBe(true);
  });
});
