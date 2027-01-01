import { TRICKPLAY_SUBTITLE_ERROR_CODES } from './contracts.ts';
import { IngestTrickplaySubtitlesError } from './IngestTrickplaySubtitlesError.ts';

const ISO639_2_TO_1: Readonly<Record<string, string>> = Object.freeze({
  eng: 'en',
  spa: 'es',
  fre: 'fr',
  fra: 'fr',
  ger: 'de',
  deu: 'de',
  ita: 'it',
  por: 'pt',
  jpn: 'ja',
  kor: 'ko',
  chi: 'zh',
  zho: 'zh',
  ara: 'ar',
  rus: 'ru',
  hin: 'hi',
  dut: 'nl',
  nld: 'nl',
  swe: 'sv',
  nor: 'no',
  dan: 'da',
  fin: 'fi',
  pol: 'pl',
  tur: 'tr',
  und: 'und',
});

const LANGUAGE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  ja: 'Japanese',
  ko: 'Korean',
  zh: 'Chinese',
  ar: 'Arabic',
  ru: 'Russian',
  hi: 'Hindi',
  nl: 'Dutch',
  sv: 'Swedish',
  no: 'Norwegian',
  da: 'Danish',
  fi: 'Finnish',
  pl: 'Polish',
  tr: 'Turkish',
  und: 'Undetermined',
});

const BCP47_PATTERN = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/;

/** Normalized language tag and display label. */
export interface NormalizedLanguageTag {
  readonly bcp47Tag: string;
  readonly baseLanguage: string;
  readonly label: string;
}

/**
 * Normalizes ISO 639-1, ISO 639-2/B/T, or BCP-47 tags into canonical BCP-47 form
 * and fails closed with `INVALID_LANGUAGE_TAG` on malformed values.
 */
export function normalizeLanguageTag(
  rawTag?: string,
  explicitLabel?: string,
): NormalizedLanguageTag {
  const trimmed = (rawTag ?? 'und').trim();
  if (trimmed.length === 0) {
    throw new IngestTrickplaySubtitlesError({
      code: TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_LANGUAGE_TAG,
      message: 'Language tag cannot be empty when provided.',
    });
  }

  const parts = trimmed.replace(/_/g, '-').split('-');
  const rawPrimary = (parts[0] ?? '').toLowerCase();
  const primary = ISO639_2_TO_1[rawPrimary] ?? rawPrimary;

  const rest = parts.slice(1).map((subtag) => {
    if (subtag.length === 4) {
      return `${subtag.slice(0, 1).toUpperCase()}${subtag.slice(1).toLowerCase()}`;
    }
    return subtag.toUpperCase();
  });

  const canonical = [primary, ...rest].join('-');
  if (!BCP47_PATTERN.test(canonical)) {
    throw new IngestTrickplaySubtitlesError({
      code: TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_LANGUAGE_TAG,
      message: `Invalid BCP-47 language tag "${trimmed}".`,
    });
  }

  const defaultLabel = LANGUAGE_LABELS[primary] ?? canonical;
  const label = explicitLabel && explicitLabel.trim().length > 0 ? explicitLabel.trim() : defaultLabel;

  return {
    bcp47Tag: canonical,
    baseLanguage: primary,
    label,
  };
}
