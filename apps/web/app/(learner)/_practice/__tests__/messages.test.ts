import { describe, expect, it } from 'vitest';
import { frameOrigin } from '../../../_ui/frame-policy';
import { readMessage, startMessage } from '../messages';

const event = (name: string, data: object) => ({
  type: `creatium:roleplay:${name}`,
  source: 'creatium-roleplay',
  data,
});
const report = (analytics: object) => ({
  type: 'coach:assessments-skill-report',
  data: { sessionId: 's', analytics },
});

describe('what a coach says', () => {
  it.each([
    [{ type: 'coach:ready' }, { type: 'ready' }],
    [{ type: 'coach:session-ended', data: { status: 'complete' } }, { type: 'finished' }],
    [{ type: 'coach:session-ended' }, { type: 'finished' }],
    [{ type: 'coach:session-ended', data: { status: 'error' } }, { type: 'broken' }],
    [
      report({ status: 'ready', skill_report: { avg_skill_score: 7.5 } }),
      { type: 'finished', score: 0.75 },
    ],
    [report({ status: 'ready', skill_report: null }), { type: 'finished' }],
  ])('reads %o', (message, read) => {
    expect(readMessage('coach', message)).toEqual(read);
  });

  it('waits for a report that is still being worked out', () => {
    expect(readMessage('coach', report({ status: 'pending' }))).toBeNull();
  });
});

describe('what a roleplay says', () => {
  it.each([
    [{ type: 'SDK_CHAT_INITIALIZED', data: { initialized: true } }, { type: 'ready' }],
    [
      event('evaluation_ready', { overallScore: 3, maxScore: 4 }),
      { type: 'finished', score: 0.75 },
    ],
    [event('evaluation_ready', { overallScore: 0, maxScore: 4 }), { type: 'finished', score: 0 }],
    [event('evaluation_ready', { overallScore: 9, maxScore: 4 }), { type: 'finished', score: 1 }],
    [event('evaluation_ready', { overallScore: null, maxScore: 4 }), { type: 'finished' }],
    [event('evaluation_ready', { overallScore: 3, maxScore: 0 }), { type: 'finished' }],
    [event('completed', { score: 3 }), { type: 'finished' }],
    [
      { type: 'rubric_evaluation_results', maxScore: 4, data: { overall_score: 2 } },
      { type: 'finished', score: 0.5 },
    ],
    [
      { type: 'rubric_evaluation_results', data: { overall_score: 2 } },
      { type: 'finished', score: 0.4 },
    ],
  ])('reads %o', (message, read) => {
    expect(readMessage('roleplay', message)).toEqual(read);
  });
});

describe('a message of no use here', () => {
  it.each([null, 'coach:ready', [], {}, { type: 7 }, { type: 'toString' }, { type: 'user_turn' }])(
    'ignores %o',
    (message) => {
      expect(readMessage('coach', message)).toBeNull();
      expect(readMessage('roleplay', message)).toBeNull();
    },
  );

  it('takes no roleplay message from a coach', () => {
    expect(
      readMessage('coach', event('evaluation_ready', { overallScore: 4, maxScore: 4 })),
    ).toBeNull();
  });
});

describe('the start message', () => {
  it('gives a coach the packet in its metadata, and starts it without one too', () => {
    const start = { type: 'coach:init', data: { metadata: { lms_packet: 'a.b.c' } } };
    expect(startMessage('coach', 'a.b.c')).toEqual(start);
    expect(startMessage('coach', null)).toEqual({ type: 'coach:init', data: {} });
  });

  it('gives a roleplay the packet, and nothing when there is none', () => {
    expect(startMessage('roleplay', 'a.b.c')).toMatchObject({
      type: 'SDK_CHAT_INITIALIZED',
      data: { lms_packet: 'a.b.c', userName: '' },
    });
    expect(startMessage('roleplay', null)).toBeNull();
  });
});

describe('the address to frame', () => {
  const OWN = 'https://lms.example.org';

  it('is another site’s web page', () => {
    expect(frameOrigin('https://coach.example.org/session/a?embed=true', OWN)).toBe(
      'https://coach.example.org',
    );
  });

  it.each([`${OWN}/session/a`, 'javascript:alert(1)', 'data:text/html,hi', 'nowhere'])(
    'is not %s',
    (address) => {
      expect(frameOrigin(address, OWN)).toBeNull();
    },
  );
});
