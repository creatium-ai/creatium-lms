import { describe, expect, it } from 'vitest';
import {
  CommunityQuery,
  CommunityRepliesQuery,
  CreateCommunityPostBody,
  EditCommunityBody,
  MAX_COMMUNITY_TEXT,
  MAX_COMMUNITY_TITLE,
} from '../community.js';
import { NoticeChoiceBody } from '../notice-choices.js';

const post = { id: 'F1B2C3D4-0000-4000-8000-000000000001', title: ' Flour? ', text: 'One\nTwo' };

describe('a post', () => {
  it('has a title of one line, a text with line breaks, and its own id', () => {
    expect(CreateCommunityPostBody.parse(post)).toEqual({
      id: post.id.toLowerCase(),
      title: 'Flour?',
      text: 'One\nTwo',
    });
  });

  it.each([
    { title: 'One\nTwo' },
    { title: 'a'.repeat(MAX_COMMUNITY_TITLE + 1) },
    { title: '\u200b' },
    { text: '' },
    { text: 'a'.repeat(MAX_COMMUNITY_TEXT + 1) },
    { text: 'bell \u0007' },
    { image: 'https://example.test/a.png' },
  ])('is refused with %j', (more) => {
    expect(CreateCommunityPostBody.safeParse({ ...post, ...more }).success).toBe(false);
  });

  it('is changed from the version somebody saw', () => {
    expect(EditCommunityBody.safeParse({ text: 'Hi' }).success).toBe(false);
    expect(EditCommunityBody.parse({ text: 'Hi', version: 1 })).toEqual({ text: 'Hi', version: 1 });
  });
});

it('a page has 25 posts, or 50 replies, unless asked otherwise', () => {
  expect(CommunityQuery.parse({})).toEqual({ limit: 25 });
  expect(CommunityRepliesQuery.parse({})).toEqual({ limit: 50 });
  expect(CommunityRepliesQuery.safeParse({ search: 'a' }).success).toBe(false);
});

it('the notices about replies are turned off in the inbox, where they come', () => {
  const choice = { notice: 'community', channel: 'inbox', on: false };
  expect(NoticeChoiceBody.safeParse(choice).success).toBe(true);
  expect(NoticeChoiceBody.safeParse({ ...choice, channel: 'email' }).success).toBe(false);
});
