import {
  VIEW_EVENT_TYPES,
  type CatalogItem,
  type ViewEvent,
} from './contracts.ts';

/** Aggregated profile signals derived from view events. */
export interface ProfileSignals {
  readonly genreAffinity: ReadonlyMap<string, number>;
  readonly suppressedMediaIds: ReadonlySet<string>;
  readonly completedGenres: ReadonlySet<string>;
}

const EVENT_AFFINITY_DELTAS: Readonly<Record<string, number>> = Object.freeze({
  [VIEW_EVENT_TYPES.IMPRESSION]: 0.1,
  [VIEW_EVENT_TYPES.WATCH_PROGRESS]: 0.5,
  [VIEW_EVENT_TYPES.WATCH_COMPLETED]: 1.0,
  [VIEW_EVENT_TYPES.LIKED]: 1.2,
  [VIEW_EVENT_TYPES.DISMISSED]: -0.6,
});

/** Aggregates normalized genre affinity and suppression sets from view events. */
export function buildProfileSignals(
  events: readonly ViewEvent[],
  catalogById: ReadonlyMap<string, CatalogItem>,
): ProfileSignals {
  const genreScores = new Map<string, number>();
  const suppressed = new Set<string>();
  const completedGenres = new Set<string>();

  for (const event of events) {
    if (
      event.eventType === VIEW_EVENT_TYPES.DISMISSED ||
      event.eventType === VIEW_EVENT_TYPES.WATCH_COMPLETED
    ) {
      suppressed.add(event.mediaId);
    }

    const catalogGenres = catalogById.get(event.mediaId)?.genres ?? [];
    const genres = event.genres && event.genres.length > 0 ? event.genres : catalogGenres;
    const delta = EVENT_AFFINITY_DELTAS[event.eventType] ?? 0;

    for (const genre of genres) {
      const normalized = genre.toLowerCase();
      genreScores.set(normalized, (genreScores.get(normalized) ?? 0) + delta);
      if (event.eventType === VIEW_EVENT_TYPES.WATCH_COMPLETED) {
        completedGenres.add(normalized);
      }
    }
  }

  let maxAbs = 1;
  for (const score of genreScores.values()) {
    maxAbs = Math.max(maxAbs, Math.abs(score));
  }
  const normalizedAffinity = new Map<string, number>();
  for (const [genre, score] of genreScores.entries()) {
    normalizedAffinity.set(genre, Math.max(0, score / maxAbs));
  }

  return { genreAffinity: normalizedAffinity, suppressedMediaIds: suppressed, completedGenres };
}
