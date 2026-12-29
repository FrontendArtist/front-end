import {
  compressImageFile,
  formatFileSize,
  IMAGE_COMPRESSION_PRESETS,
} from '../imageCompressor';

describe('imageCompressor', () => {
  const originalCreateImageBitmap = global.createImageBitmap;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalToBlob = HTMLCanvasElement.prototype.toBlob;

  afterEach(() => {
    global.createImageBitmap = originalCreateImageBitmap;
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    HTMLCanvasElement.prototype.toBlob = originalToBlob;
    jest.restoreAllMocks();
  });

  test('formatFileSize formats bytes, KB, and MB cleanly', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(112 * 1024)).toBe('112 KB');
    expect(formatFileSize(1.15 * 1024 * 1024)).toBe('1.15 MB');
  });

  test('returns original file untouched when disabled', async () => {
    const file = new File([new Uint8Array(5000)], 'photo.jpg', { type: 'image/jpeg' });
    const res = await compressImageFile(file, { enabled: false });
    expect(res.wasCompressed).toBe(false);
    expect(res.file).toBe(file);
    expect(res.originalSize).toBe(5000);
    expect(res.compressedSize).toBe(5000);
  });

  test('skips GIF and SVG files', async () => {
    const gif = new File([new Uint8Array(4000)], 'anim.gif', { type: 'image/gif' });
    const svg = new File(['<svg></svg>'], 'icon.svg', { type: 'image/svg+xml' });

    const gifRes = await compressImageFile(gif, { enabled: true });
    const svgRes = await compressImageFile(svg, { enabled: true });

    expect(gifRes.wasCompressed).toBe(false);
    expect(gifRes.file).toBe(gif);
    expect(svgRes.wasCompressed).toBe(false);
    expect(svgRes.file).toBe(svg);
  });

  test('downscales oversized image and encodes to smaller WebP file', async () => {
    const closeMock = jest.fn();
    global.createImageBitmap = jest.fn().mockResolvedValue({
      width: 2000,
      height: 1000,
      close: closeMock,
    });

    const drawImageMock = jest.fn();
    HTMLCanvasElement.prototype.getContext = jest.fn().mockReturnValue({
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
      drawImage: drawImageMock,
    });
    HTMLCanvasElement.prototype.toBlob = jest.fn((cb, type, quality) => {
      expect(type).toBe('image/webp');
      expect(quality).toBe(IMAGE_COMPRESSION_PRESETS.balanced.quality);
      cb(new Blob([new Uint8Array(1200)], { type: 'image/webp' }));
    });

    const file = new File([new Uint8Array(8000)], 'big-photo.png', { type: 'image/png' });
    const res = await compressImageFile(file, { enabled: true, preset: 'balanced' });

    expect(res.wasCompressed).toBe(true);
    expect(res.width).toBe(1000);
    expect(res.height).toBe(500);
    expect(res.file.name).toBe('big-photo.webp');
    expect(res.file.type).toBe('image/webp');
    expect(res.originalSize).toBe(8000);
    expect(res.compressedSize).toBe(1200);
    expect(drawImageMock).toHaveBeenCalledWith(expect.any(Object), 0, 0, 1000, 500);
    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  test('keeps original file when compressed WebP blob is larger or equal', async () => {
    global.createImageBitmap = jest.fn().mockResolvedValue({
      width: 600,
      height: 600,
      close: jest.fn(),
    });
    HTMLCanvasElement.prototype.getContext = jest.fn().mockReturnValue({
      drawImage: jest.fn(),
    });
    HTMLCanvasElement.prototype.toBlob = jest.fn((cb) => {
      cb(new Blob([new Uint8Array(5000)], { type: 'image/webp' }));
    });

    const file = new File([new Uint8Array(2000)], 'tiny.webp', { type: 'image/webp' });
    const res = await compressImageFile(file, { enabled: true, preset: 'balanced' });

    expect(res.wasCompressed).toBe(false);
    expect(res.file).toBe(file);
  });
});
