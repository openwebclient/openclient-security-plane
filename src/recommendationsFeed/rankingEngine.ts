import { createHash } from 'node:crypto';
import {
  RANKING_VERSION_BY_VARIANT,
  RECOMMENDATIONS_LIMITS,
} from './constants.ts';
import {
  RECOMMENDATIONS_SCHEMA_VERSION,
  type CatalogItem,
  type ProjectFeedInput,
  type RankedFeedItem,
  type RankingVariant,
  type RankingWeights,
  type RecommendationsFeedProjection,
} from './contracts.ts';
import { buildProfileSignals, type ProfileSignals } from './signalBuilder.ts';

function roundScore(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function scoreCatalogItem(
  item: CatalogItem,
  signals: ProfileSignals,
  weights: RankingWeights,
  nowEpochSec: number,
): { readonly score: number; readonly reasons: readonly string[] } {
  const reasons: string[] = [];
  let affinitySum = 0;
  let hasCompletedGenre = false;

  for (const genre of item.genres) {
    const key = genre.toLowerCase();
    affinitySum += signals.genreAffinity.get(key) ?? 0;
    if (signals.completedGenres.has(key)) hasCompletedGenre = true;
  }
  const affinity = item.genres.length > 0 ? Math.min(1, affinitySum / item.genres.length) : 0;
  if (affinity > 0) reasons.push('genre_affinity');

  const ageSec = Math.max(0, nowEpochSec - item.publishedAtEpochSec);
  const freshness = Math.exp((-Math.LN2 * ageSec) / RECOMMENDATIONS_LIMITS.freshnessHalfLifeSec);
  if (freshness >= 0.5) reasons.push('fresh_release');

  const completionBonus = hasCompletedGenre ? weights.completionBoost : 0;
  if (completionBonus > 0) reasons.push('completion_affinity');
  if (item.popularityScore >= 0.7) reasons.push('popular');

  const rawScore =
    affinity * weights.affinityWeight +
    freshness * weights.freshnessWeight +
    item.popularityScore * weights.popularityWeight +
    completionBonus;

  return { score: roundScore(rawScore), reasons };
}

/** Projects a deterministic, versioned recommendations feed from view events and catalog. */
export function computeRecommendationsProjection(
  input: ProjectFeedInput,
  variant: RankingVariant,
  experimentKey: string,
  weights: RankingWeights,
  limit: number,
): RecommendationsFeedProjection {
  const catalogById = new Map<string, CatalogItem>();
  for (const item of input.catalog) {
    catalogById.set(item.mediaId, item);
  }

  const signals = buildProfileSignals(input.events, catalogById);
  const scored: Array<{ readonly item: CatalogItem; readonly score: number; readonly reasons: readonly string[] }> = [];

  for (const item of input.catalog) {
    if (signals.suppressedMediaIds.has(item.mediaId)) continue;
    const { score, reasons } = scoreCatalogItem(item, signals, weights, input.nowEpochSec);
    scored.push({ item, score, reasons });
  }

  scored.sort((a, b) =>
    b.score !== a.score ? b.score - a.score : a.item.mediaId.localeCompare(b.item.mediaId),
  );

  const items: RankedFeedItem[] = scored.slice(0, limit).map((entry, idx) => ({
    mediaId: entry.item.mediaId,
    title: entry.item.title,
    rank: idx + 1,
    score: entry.score,
    genres: [...entry.item.genres],
    reasons: entry.reasons,
  }));

  const suppressedMediaIds = [...signals.suppressedMediaIds].sort((a, b) => a.localeCompare(b));
  const rankingVersion = RANKING_VERSION_BY_VARIANT[variant];
  const projectionId = createHash('sha256')
    .update(
      JSON.stringify({
        accountId: input.accountId,
        profileId: input.profileId,
        variant,
        rankingVersion,
        nowEpochSec: input.nowEpochSec,
        items: items.map((item) => item.mediaId),
      }),
    )
    .digest('hex')
    .slice(0, 24);

  return {
    schemaVersion: RECOMMENDATIONS_SCHEMA_VERSION,
    projectionId: `proj_${projectionId}`,
    accountId: input.accountId,
    profileId: input.profileId,
    rankingVersion,
    variant,
    experimentKey,
    generatedAtEpochSec: input.nowEpochSec,
    items,
    suppressedMediaIds,
  };
}
