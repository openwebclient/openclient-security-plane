import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runRecommendationsFeedCli, VIEW_EVENT_TYPES, type ProjectFeedInput } from '../index.ts';

const SAMPLE_INPUT: ProjectFeedInput = {
  accountId: 'acc-cli',
  profileId: 'prof-cli',
  nowEpochSec: 1_750_000_000,
  events: [
    {
      clientEventId: 'evt-cli-1',
      mediaId: 'm-1',
      eventType: VIEW_EVENT_TYPES.WATCH_PROGRESS,
      occurredAtEpochSec: 1_749_999_000,
      progressRatio: 0.4,
    },
  ],
  catalog: [
    {
      mediaId: 'm-2',
      title: 'Solaris',
      genres: ['sci-fi'],
      popularityScore: 0.9,
      publishedAtEpochSec: 1_749_950_000,
    },
  ],
};

describe('runRecommendationsFeedCli', () => {
  it('prints help text with exit code 0', async () => {
    const res = await runRecommendationsFeedCli(['--help']);
    assert.equal(res.exitCode, 0);
    assert.match(res.stdout, /Usage: recommendations-feed-projection/);
  });

  it('outputs JSON and CSV projections from stdin', async () => {
    const jsonRes = await runRecommendationsFeedCli(
      ['--variant', 'freshness_v2'],
      JSON.stringify(SAMPLE_INPUT),
    );
    assert.equal(jsonRes.exitCode, 0);
    assert.match(jsonRes.stdout, /"variant": "freshness_v2"/);

    const csvRes = await runRecommendationsFeedCli(
      ['--format', 'csv'],
      JSON.stringify(SAMPLE_INPUT),
    );
    assert.equal(csvRes.exitCode, 0);
    assert.match(csvRes.stdout, /rank,mediaId,title,score,variant,rankingVersion/);
    assert.match(csvRes.stdout, /1,m-2,"Solaris"/);
  });

  it('fails closed with exit code 1 on invalid input', async () => {
    const res = await runRecommendationsFeedCli(['--format', 'xml'], JSON.stringify(SAMPLE_INPUT));
    assert.equal(res.exitCode, 1);
    assert.match(res.stderr, /Invalid --format/);
  });
});
