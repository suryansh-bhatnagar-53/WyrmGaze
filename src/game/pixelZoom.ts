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
