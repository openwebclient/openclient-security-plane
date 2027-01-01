import {
  GOLDEN_ARTIFACT_KINDS,
  type GoldenBifIndex,
  type GoldenComparisonResult,
  type GoldenDiffEntry,
  type GoldenRungArtifact,
  type GoldenSubtitleArtifact,
} from '#contracts/index';
import { sha256Hex } from '../crypto/index.ts';

/** Actual packaged outputs produced by a pipeline run for golden comparison. */
export interface ActualPackagedArtifacts {
  readonly manifest: string;
  readonly rungs: readonly GoldenRungArtifact[];
  readonly bifIndex: GoldenBifIndex;
  readonly subtitles: readonly GoldenSubtitleArtifact[];
}

/** Expected golden artifacts from a generated corpus fixture. */
export interface ExpectedGoldenArtifacts {
  readonly goldenManifest: string;
  readonly goldenManifestChecksumSha256: string;
  readonly goldenRungs: readonly GoldenRungArtifact[];
  readonly goldenBifIndex: GoldenBifIndex;
  readonly goldenSubtitles: readonly GoldenSubtitleArtifact[];
}

/**
 * Compares actual packaged artifacts (manifest, rungs, BIF index, subtitles)
 * against expected golden artifacts using deterministic SHA-256 digests.
 */
export function compareGoldenArtifacts(
  expected: ExpectedGoldenArtifacts,
  actual: ActualPackagedArtifacts,
): GoldenComparisonResult {
  const diffs: GoldenDiffEntry[] = [];

  const actualManifestChecksum = sha256Hex(actual.manifest);
  const manifestMatched =
    actualManifestChecksum === expected.goldenManifestChecksumSha256
    && actual.manifest === expected.goldenManifest;
  diffs.push({
    artifactKind: GOLDEN_ARTIFACT_KINDS.MANIFEST,
    artifactId: 'master-manifest',
    matched: manifestMatched,
    expectedChecksum: expected.goldenManifestChecksumSha256,
    actualChecksum: actualManifestChecksum,
    detail: manifestMatched
      ? 'Master manifest matches golden SHA-256'
      : 'Master manifest checksum or content mismatch',
  });

  const actualRungsById = new Map(actual.rungs.map((r) => [r.renditionId, r]));
  for (const expectedRung of expected.goldenRungs) {
    const actualRung = actualRungsById.get(expectedRung.renditionId);
    const actualChecksum = actualRung ? sha256Hex(actualRung.playlistContent) : 'missing';

    const matched =
      actualRung !== undefined
      && actualChecksum === expectedRung.checksumSha256
      && actualRung.segmentCount === expectedRung.segmentCount;

    diffs.push({
      artifactKind: GOLDEN_ARTIFACT_KINDS.RUNG,
      artifactId: expectedRung.renditionId,
      matched,
      expectedChecksum: expectedRung.checksumSha256,
      actualChecksum,
      detail: matched
        ? `Rung ${expectedRung.renditionId} playlist (${String(expectedRung.segmentCount)} segments) matches golden`
        : `Rung ${expectedRung.renditionId} mismatch or missing`,
    });
  }

  const bifMatched =
    actual.bifIndex.checksumSha256 === expected.goldenBifIndex.checksumSha256
    && actual.bifIndex.frameCount === expected.goldenBifIndex.frameCount
    && actual.bifIndex.intervalMs === expected.goldenBifIndex.intervalMs;
  diffs.push({
    artifactKind: GOLDEN_ARTIFACT_KINDS.BIF,
    artifactId: 'trickplay-bif',
    matched: bifMatched,
    expectedChecksum: expected.goldenBifIndex.checksumSha256,
    actualChecksum: actual.bifIndex.checksumSha256,
    detail: bifMatched
      ? `BIF index (${String(expected.goldenBifIndex.frameCount)} frames) matches golden`
      : 'BIF trickplay index mismatch',
  });

  const actualSubsByLang = new Map(actual.subtitles.map((s) => [s.language, s]));
  for (const expectedSub of expected.goldenSubtitles) {
    const actualSub = actualSubsByLang.get(expectedSub.language);
    const actualChecksum = actualSub ? sha256Hex(actualSub.content) : 'missing';

    const matched =
      actualSub !== undefined
      && actualChecksum === expectedSub.checksumSha256
      && actualSub.format === expectedSub.format;

    diffs.push({
      artifactKind: GOLDEN_ARTIFACT_KINDS.SUBTITLE,
      artifactId: `${expectedSub.language}.${expectedSub.format}`,
      matched,
      expectedChecksum: expectedSub.checksumSha256,
      actualChecksum,
      detail: matched
        ? `Subtitle ${expectedSub.language}.${expectedSub.format} matches golden`
        : `Subtitle ${expectedSub.language}.${expectedSub.format} mismatch or missing`,
    });
  }

  return {
    passed: diffs.every((entry) => entry.matched),
    diffs,
  };
}
