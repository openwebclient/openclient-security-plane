import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  IngestTrickplaySubtitlesError,
  normalizeLanguageTag,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
} from '../index.ts';

describe('normalizeLanguageTag', () => {
  it('normalizes ISO 639-2 and BCP-47 tags into canonical BCP-47 form', () => {
    assert.deepEqual(normalizeLanguageTag('eng'), {
      bcp47Tag: 'en',
      baseLanguage: 'en',
      label: 'English',
    });
    assert.deepEqual(normalizeLanguageTag('fre'), {
      bcp47Tag: 'fr',
      baseLanguage: 'fr',
      label: 'French',
    });
    assert.deepEqual(normalizeLanguageTag('en_us'), {
      bcp47Tag: 'en-US',
      baseLanguage: 'en',
      label: 'English',
    });
    assert.deepEqual(normalizeLanguageTag('pt-br', 'Portugues (BR)'), {
      bcp47Tag: 'pt-BR',
      baseLanguage: 'pt',
      label: 'Portugues (BR)',
    });
    assert.deepEqual(normalizeLanguageTag(undefined), {
      bcp47Tag: 'und',
      baseLanguage: 'und',
      label: 'Undetermined',
    });
  });

  it('fails closed on empty or invalid language tags', () => {
    assert.throws(
      () => normalizeLanguageTag('   '),
      (err: unknown) =>
        err instanceof IngestTrickplaySubtitlesError &&
        err.code === TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_LANGUAGE_TAG,
    );
    assert.throws(
      () => normalizeLanguageTag('12345-invalid'),
      (err: unknown) =>
        err instanceof IngestTrickplaySubtitlesError &&
        err.code === TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_LANGUAGE_TAG,
    );
  });
});
