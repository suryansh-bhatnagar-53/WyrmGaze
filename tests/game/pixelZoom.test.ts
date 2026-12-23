import { describe, expect, it } from 'vitest';
import { BRIGHTNESS_RANGE } from '../../src/core/save';
import { brightnessFilter, fillZoom, pixelPerfectZoom } from '../../src/game/pixelZoom';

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

describe('fillZoom (Options: Scaling "Fill")', () => {
  it('fills the window on its tighter side, whole pixels or not', () => {
    // 1366×768 at 100%: sharp is 2× (960 px wide); fill is 768 / 270 = 2.84×.
    expect(pixelPerfectZoom(1366, 768, 1, W, H)).toBe(2);
    expect(fillZoom(1366, 768, 1, W, H)).toBeCloseTo(768 / 270, 9);
    expect(H * fillZoom(1366, 768, 1, W, H)).toBeCloseTo(768, 9);
    expect(W * fillZoom(1366, 768, 1, W, H)).toBeLessThanOrEqual(1366);
  });

  it('is the same as sharp when a whole number fits exactly', () => {
    expect(fillZoom(1920, 1080, 1, W, H)).toBe(4);
  });

  it('is never smaller than sharp (a tiny window keeps one device pixel)', () => {
    for (const [w, h, dpr] of [
      [1366, 768, 1],
      [1024, 768, 1.25],
      [200, 100, 1],
      [2560, 1440, 1.5],
    ] as const) {
      expect(fillZoom(w, h, dpr, W, H)).toBeGreaterThanOrEqual(pixelPerfectZoom(w, h, dpr, W, H));
    }
  });
});

describe('brightnessFilter (Options: Brightness)', () => {
  it('filters nothing at 100%', () => {
    expect(brightnessFilter(1, BRIGHTNESS_RANGE)).toBe('none');
  });

  it('darkens and brightens as a factor on every colour', () => {
    expect(brightnessFilter(0.7, BRIGHTNESS_RANGE)).toBe('brightness(0.70)');
    expect(brightnessFilter(1.15, BRIGHTNESS_RANGE)).toBe('brightness(1.15)');
  });

  it('keeps to the 70–130% range', () => {
    expect(brightnessFilter(0.2, BRIGHTNESS_RANGE)).toBe('brightness(0.70)');
    expect(brightnessFilter(2, BRIGHTNESS_RANGE)).toBe('brightness(1.30)');
  });
});
