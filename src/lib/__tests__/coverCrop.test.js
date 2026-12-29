import {
  normalizeCoverCrop,
  isCoverCropApplicable,
  getCoverCropCanvasStyle,
  computeCoverFit,
  clampCropOffsets,
  cropStateToPercentages,
  percentagesToCropState,
} from '../coverCrop';

describe('coverCrop utilities', () => {
  test('normalizeCoverCrop accepts valid values and rounds to 2 decimals', () => {
    expect(
      normalizeCoverCrop({ x: 10.126, y: 20.444, width: 80.555, height: 45.2, imageId: '42' })
    ).toEqual({
      x: 10.13,
      y: 20.44,
      width: 80.56,
      height: 45.2,
      imageId: 42,
    });
  });

  test('normalizeCoverCrop rejects invalid or out-of-bounds payloads', () => {
    expect(normalizeCoverCrop(null)).toBeNull();
    expect(normalizeCoverCrop('bad')).toBeNull();
    expect(normalizeCoverCrop([])).toBeNull();
    expect(normalizeCoverCrop({ x: -1, y: 0, width: 50, height: 50 })).toBeNull();
    expect(normalizeCoverCrop({ x: 60, y: 0, width: 50, height: 50 })).toBeNull();
    expect(normalizeCoverCrop({ x: 0, y: 0, width: 0, height: 50 })).toBeNull();
    expect(normalizeCoverCrop({ x: 0, y: 0, width: 50, height: 101 })).toBeNull();
    expect(normalizeCoverCrop({ x: NaN, y: 0, width: 50, height: 50 })).toBeNull();
  });

  test('isCoverCropApplicable checks imageId match and allows missing ids', () => {
    const crop = { x: 0, y: 20, width: 100, height: 56.25, imageId: 12 };
    expect(isCoverCropApplicable(crop, 12)).toBe(true);
    expect(isCoverCropApplicable(crop, '12')).toBe(true);
    expect(isCoverCropApplicable(crop, 99)).toBe(false);
    expect(isCoverCropApplicable(crop, null)).toBe(true);
    expect(isCoverCropApplicable({ x: 0, y: 20, width: 100, height: 56.25, imageId: null }, 99)).toBe(true);
  });

  test('getCoverCropCanvasStyle returns exact CSS percentages and ignores mismatched imageId', () => {
    expect(
      getCoverCropCanvasStyle({ x: 10, y: 20, width: 80, height: 45, imageId: 7 }, 7)
    ).toEqual({
      width: '125.0000%',
      height: '222.2222%',
      left: '-12.5000%',
      top: '-44.4444%',
    });

    expect(
      getCoverCropCanvasStyle({ x: 10, y: 20, width: 80, height: 45, imageId: 7 }, 8)
    ).toBeNull();
  });

  test('computeCoverFit, clampCropOffsets, and percentage round-trip work for square and portrait images', () => {
    const frameW = 320;
    const frameH = 180;
    const natW = 1000;
    const natH = 1000;

    expect(computeCoverFit(frameW, frameH, natW, natH)).toEqual({
      baseW: 320,
      baseH: 320,
    });

    const clamped = clampCropOffsets({
      frameW,
      frameH,
      natW,
      natH,
      zoom: 1,
      offsetX: 50,
      offsetY: 200,
    });
    expect(clamped.offsetX).toBe(0);
    expect(clamped.offsetY).toBe(70);

    const crop = cropStateToPercentages({
      frameW,
      frameH,
      natW,
      natH,
      zoom: 1.5,
      offsetX: -30,
      offsetY: 45,
    });
    expect(crop.x).toBeGreaterThanOrEqual(0);
    expect(crop.y).toBeGreaterThanOrEqual(0);
    expect(crop.width).toBeCloseTo(66.67, 1);
    expect(crop.height).toBeCloseTo(37.5, 1);

    const restored = percentagesToCropState({ crop, frameW, frameH, natW, natH });
    expect(restored.zoom).toBeCloseTo(1.5, 1);
    expect(restored.offsetX).toBeCloseTo(-30, 0);
    expect(restored.offsetY).toBeCloseTo(45, 0);
  });
});
