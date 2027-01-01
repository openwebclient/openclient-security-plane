import { CatalogSearchError } from './CatalogSearchError.ts';
import {
  CATALOG_ERROR_CODES,
  CATALOG_SEARCH_LIMITS,
  type LocalizedCatalogFields,
} from './catalogSearchTypes.ts';

const BCP47_PATTERN = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;

/**
 * Normalizes a BCP-47 locale tag (e.g. `en_us` -> `en-US`, `fr` -> `fr`).
 * Throws `INVALID_CATALOG_LOCALE` when malformed.
 */
export function normalizeLocaleTag(rawLocale: string): string {
  const cleaned = rawLocale.trim().replace(/_/g, '-');
  if (!BCP47_PATTERN.test(cleaned)) {
    throw new CatalogSearchError(
      CATALOG_ERROR_CODES.INVALID_LOCALE,
      `Invalid BCP-47 locale tag "${rawLocale}".`,
      400,
    );
  }

  const parts = cleaned.split('-');
  return parts
    .map((part, idx) => {
      if (idx === 0) return part.toLowerCase();
      if (part.length === 2) return part.toUpperCase();
      if (part.length === 4) return `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}`;
      return part.toLowerCase();
    })
    .join('-');
}

/**
 * Normalizes a map of localized catalog fields, preserving all locale entries
 * for lossless round-trip storage.
 */
export function normalizeLocalizedMap(
  rawMap: Readonly<Record<string, LocalizedCatalogFields>>,
  defaultLocale: string,
): Readonly<Record<string, LocalizedCatalogFields>> {
  const normalized: Record<string, LocalizedCatalogFields> = {};
  for (const [localeKey, fields] of Object.entries(rawMap)) {
    const cleanLocale = normalizeLocaleTag(localeKey);
    const title = fields.title.trim();

    if (title.length === 0) {
      throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, `Localized title for "${cleanLocale}" must be non-empty.`, 400);
    }
    if (fields.genres.length > CATALOG_SEARCH_LIMITS.maxGenres) {
      throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, `Genres for "${cleanLocale}" exceed max of ${CATALOG_SEARCH_LIMITS.maxGenres}.`, 400);
    }
    if (fields.tags.length > CATALOG_SEARCH_LIMITS.maxTags) {
      throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, `Tags for "${cleanLocale}" exceed max of ${CATALOG_SEARCH_LIMITS.maxTags}.`, 400);
    }

    normalized[cleanLocale] = Object.freeze({
      title,
      synopsis: fields.synopsis.trim(),
      genres: Object.freeze(fields.genres.map((g) => g.trim()).filter((g) => g.length > 0)),
      tags: Object.freeze(fields.tags.map((t) => t.trim()).filter((t) => t.length > 0)),
    });
  }

  if (!normalized[defaultLocale]) {
    throw new CatalogSearchError(
      CATALOG_ERROR_CODES.INVALID_LOCALE,
      `Localized map must include defaultLocale "${defaultLocale}".`,
      400,
    );
  }

  return Object.freeze(normalized);
}

/**
 * Resolves localized fields using exact locale -> language-prefix -> defaultLocale -> first entry.
 */
export function resolveLocalizedFields(
  localized: Readonly<Record<string, LocalizedCatalogFields>>,
  requestedLocale: string,
  defaultLocale: string,
): { readonly resolvedLocale: string; readonly fields: LocalizedCatalogFields } {
  const exact = localized[requestedLocale];
  if (exact) {
    return { resolvedLocale: requestedLocale, fields: exact };
  }

  const languagePrefix = requestedLocale.split('-')[0]?.toLowerCase() ?? '';
  if (languagePrefix.length > 0) {
    const prefixMatch = Object.keys(localized)
      .sort()
      .find((key) => key.toLowerCase() === languagePrefix || key.toLowerCase().startsWith(`${languagePrefix}-`));
    if (prefixMatch && localized[prefixMatch]) {
      return { resolvedLocale: prefixMatch, fields: localized[prefixMatch] };
    }
  }

  const fallback = localized[defaultLocale];
  if (fallback) {
    return { resolvedLocale: defaultLocale, fields: fallback };
  }

  const firstKey = Object.keys(localized).sort()[0];
  if (firstKey && localized[firstKey]) {
    return { resolvedLocale: firstKey, fields: localized[firstKey] };
  }

  throw new CatalogSearchError(
    CATALOG_ERROR_CODES.INVALID_LOCALE,
    'Catalog item has no localized fields.',
    500,
  );
}
