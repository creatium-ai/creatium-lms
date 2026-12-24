// A coach on its own server: what a launch of one answers, the page it opens, and the result that
// comes back. The page says what a real coach says to the page around it, and nothing else.
import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { ContextLaunchResponse, LaunchResultResponse } from '@open-lms/contracts';
import {
  complete,
  courseRefusal,
  NOT_VALID,
  openCourse,
  refuse,
  shown,
  startLaunch,
  type Answer,
} from './learning.ts';
import { packetFor, signedScores } from './coach-results.ts';
import type { Session } from './sessions.ts';

const PAGE = /^\/__coach\/session\/[\w-]+$/;

/** Starts the caller's attempt at a coach, and says what the course page frames. */
export function launchCoach(session: Session, courseId: string): Answer {
  const opened = openCourse(session, courseId, ({ kind }) => kind === 'coach');
  if ('refused' in opened) {
    return opened.refused;
  }
  const { found, content } = opened;
  if (!('targetId' in content)) {
    return NOT_VALID;
  }
  const launchId = randomUUID();
  startLaunch(found, launchId);
  const body: ContextLaunchResponse = {
    launchId,
    launchUrl: `${content.url}/session/${content.targetId}?embed=true`,
    signedPacket: packetFor(launchId),
  };
  return { ok: true, body };
}

const isResult = (body: unknown): body is { score?: number } => {
  const score = (body as { score?: unknown } | null)?.score;
  return score === undefined || (typeof score === 'number' && score >= 0 && score <= 1);
};

/** The session of a launch is over. A score in the body is not kept, as in the real API. */
export function recordResult(session: Session, launchId: string, body: unknown): Answer {
  if (!isResult(body)) {
    return NOT_VALID;
  }
  const found = session.enrolments.find((enrolment) => enrolment.attempt?.launchId === launchId);
  if (!found?.attempt) {
    return refuse(404, 'not_found');
  }
  const refused = courseRefusal(found);
  if (refused) {
    return refused;
  }
  const now = new Date().toISOString();
  complete(found, found.attempt, now);
  const score = signedScores.get(launchId) ?? null;
  const answer: LaunchResultResponse = { attempt: shown(found.attempt), score, recordedAt: now };
  return { ok: true, body: answer };
}

const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Coach</title></head>
<body><main><h1>Coach</h1><p id="state">Waiting for the course page</p>
<button id="end" hidden>End the session</button></main><script>
  const state = document.getElementById('state');
  const end = document.getElementById('end');
  let host = null;
  let packet;
  const say = (type, data) => parent.postMessage({ type, data }, host ?? '*');
  addEventListener('message', ({ data, origin, source }) => {
    if (source !== parent || data.type !== 'coach:init') return;
    host = origin;
    packet = data.data.metadata?.lms_packet;
    state.textContent = packet ? 'Ready with your context' : 'Ready';
    end.hidden = false;
  });
  end.addEventListener('click', () => {
    state.textContent = 'The session is over';
    end.hidden = true;
    say('coach:session-ended', { sessionId: 'mock', status: 'complete' });
    // Its own server sends the score to the LMS first, and only then does the page say so.
    setTimeout(async () => {
      await fetch('/__coach/finish', { method: 'POST', body: packet });
      say('coach:assessments-skill-report', {
        sessionId: 'mock',
        analytics: { status: 'ready', skill_report: { avg_skill_score: 8 } },
      });
    }, 300);
  });
  say('coach:ready');
</script></body></html>`;

/** The coach's own page. False when the address is not one. */
export function answerCoach(res: ServerResponse, url: URL): boolean {
  if (!PAGE.test(url.pathname)) {
    return false;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(HTML);
  return true;
}
