/**
 * Picks the canvas zoom so every game pixel covers a whole number of real
 * (device) pixels on the screen.
 *
 * Why device pixels and not CSS pixels: many Windows laptops run at 125% or
 * 150% display scaling (devicePixelRatio 1.25 or 1.5). There, a CSS zoom of 2
 * is 2.5 real pixels per game pixel, so the browser draws pixels unevenly,
 * some 2 wide and some 3 wide. Instead we find the biggest whole number of
 * device pixels that fits the window, then convert it back to CSS pixels.
 *
 * Plain function with no Phaser import, so it can be unit-tested in Node.
 */
export function pixelPerfectZoom(
  viewWidth: number,
  viewHeight: number,
  devicePixelRatio: number,
  gameWidth: number,
  gameHeight: number,
): number {
  const fitWidth = (viewWidth * devicePixelRatio) / gameWidth;
  const fitHeight = (viewHeight * devicePixelRatio) / gameHeight;

  // The tiny epsilon stops floating-point error turning an exact 4 into 3.999…
  // and rounding down a whole step. Never go below 1 device pixel.
  const devicePixelsPerGamePixel = Math.max(1, Math.floor(Math.min(fitWidth, fitHeight) + 1e-9));

  return devicePixelsPerGamePixel / devicePixelRatio;
}

/**
 * The "fill" scaling (Options → Display): the biggest zoom that fits the window, whole pixels or
 * not, so the black borders are as thin as they can be. `pixelArt` keeps the scaled pixels sharp,
 * but some come out a device pixel wider than others. Never smaller than the sharp zoom (which
 * never goes below 1 device pixel).
 */
export function fillZoom(
  viewWidth: number,
  viewHeight: number,
  devicePixelRatio: number,
  gameWidth: number,
  gameHeight: number,
): number {
  const fit = Math.min(viewWidth / gameWidth, viewHeight / gameHeight);
  return Math.max(pixelPerfectZoom(viewWidth, viewHeight, devicePixelRatio, gameWidth, gameHeight), fit);
}

/**
 * The CSS filter for the brightness setting (0.7–1.3, a factor on every colour), or 'none' at 100%,
 * so the browser does no filtering at all by default. Out-of-range values are clamped.
 */
export function brightnessFilter(brightness: number, range: readonly [number, number]): string {
  const value = Math.min(range[1], Math.max(range[0], brightness));
  return Math.abs(value - 1) < 1e-9 ? 'none' : `brightness(${value.toFixed(2)})`;
}
