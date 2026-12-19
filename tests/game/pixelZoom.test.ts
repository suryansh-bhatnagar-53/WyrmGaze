import { describe, expect, it } from 'vitest';
import { pixelPerfectZoom } from '../../src/game/pixelZoom';

const W = 480;
const H = 270;

describe('pixelPerfectZoom', () => {
  it('gives 4× on a 1920×1080 screen at 100% scaling', () => {
    expect(pixelPerfectZoom(1920, 1080, 1, W, H)).toBe(4);
  });

  it('fills a 1080p laptop at 125% scaling exactly (4 device pixels per game pixel)', () => {
    // The browser reports 1536×864 CSS pixels; 1536 × 1.25 = 1920 real pixels.
    // toBeCloseTo, not toBe: 4 / 1.25 = 3.2 has no exact binary form.
    const zoom = pixelPerfectZoom(1536, 864, 1.25, W, H);
    expect(zoom * 1.25).toBeCloseTo(4, 9);
    expect(W * zoom).toBeCloseTo(1536, 9);
  });

  it('rounds down to fit the smaller side', () => {
    // 1024×768 at 125%: 1280×960 real pixels -> min(2.67, 3.56) -> 2 device px.
    expect(pixelPerfectZoom(1024, 768, 1.25, W, H) * 1.25).toBeCloseTo(2, 9);
  });

  it('never goes below one device pixel per game pixel', () => {
    expect(pixelPerfectZoom(200, 100, 1, W, H)).toBe(1);
    expect(pixelPerfectZoom(200, 100, 2, W, H)).toBe(0.5);
  });

  it('always lands on a whole number of device pixels', () => {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 3]) {
      const devicePixels = pixelPerfectZoom(1366, 768, dpr, W, H) * dpr;
      expect(devicePixels).toBeCloseTo(Math.round(devicePixels), 9);
    }
  });
});
