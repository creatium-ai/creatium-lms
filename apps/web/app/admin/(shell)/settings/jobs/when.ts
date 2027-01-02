import type { BackgroundJob } from '@open-lms/contracts';

const MINUTE = 60_000;
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

function dayOf(date: Date, now: Date) {
  if (date.toDateString() === now.toDateString()) {
    return 'today';
  }
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: now.getFullYear() === date.getFullYear() ? undefined : 'numeric',
  });
}

export function when(at: string, now: Date, outcome: BackgroundJob['outcome']) {
  const date = new Date(at);
  const minutes = Math.floor((now.getTime() - date.getTime()) / MINUTE);
  const running = outcome === 'running';
  if (minutes < 1) {
    return running ? 'now' : 'just now';
  }
  if (minutes < 60) {
    const duration = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
    return running ? `for ${duration}` : `${duration} ago`;
  }
  const day = dayOf(date, now);
  return `${running ? 'since ' : ''}${day} at ${clock.format(date)}`;
}
