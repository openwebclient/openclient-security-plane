import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractHdrInfo,
  normalizeContainerFormat,
  parseFrameRate,
  parsePositiveNumber,
} from '../streamNormalizer.ts';

describe('streamNormalizer', () => {
  it('parses positive numbers, rational frame rates, and container formats', () => {
    assert.equal(parsePositiveNumber('120.5'), 120.5);
    assert.equal(parsePositiveNumber('0'), undefined);
    assert.equal(parseFrameRate('24000/1001'), 23.976);
    assert.equal(parseFrameRate('30'), 30);
    assert.equal(parseFrameRate('0/0'), undefined);
    assert.equal(normalizeContainerFormat('mov,mp4,m4a,3gp,3g2,mj2'), 'mp4');
    assert.equal(normalizeContainerFormat('matroska,webm'), 'matroska');
  });

  it('extracts HDR signaling from video streams', () => {
    assert.deepEqual(extractHdrInfo([{ index: 0, codec_type: 'audio', codec_name: 'aac' }]), { isHdr: false });
    assert.deepEqual(
      extractHdrInfo([
        { index: 0, codec_type: 'video', codec_name: 'hevc', color_transfer: 'smpte2084', color_primaries: 'bt2020' },
      ]),
      { isHdr: true, transfer: 'smpte2084', primaries: 'bt2020' },
    );
  });
});
