import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { render, waitFor } from '@testing-library/react';
import Plyr from 'plyr';
import PlyrAudioPlayer from '../PlyrAudioPlayer';

jest.mock('plyr', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    destroy: jest.fn(),
  })),
}));

test('uses a same-origin sprite containing the audio control icons', async () => {
  render(<PlyrAudioPlayer src="/lesson.mp3" />);

  await waitFor(() => expect(Plyr).toHaveBeenCalledTimes(1));
  const [audio, options] = Plyr.mock.calls[0];
  expect(audio.tagName).toBe('AUDIO');
  expect(options.iconUrl).toMatch(/^\/vendor\/plyr\/[\d.]+\/plyr\.svg$/);
  expect(new URL(options.iconUrl, window.location.href).origin).toBe(window.location.origin);
  expect(options.controls).toEqual([
    'rewind', 'play', 'fast-forward', 'progress', 'current-time', 'duration', 'mute', 'volume',
  ]);

  const sprite = readFileSync(resolve(process.cwd(), `public${options.iconUrl}`), 'utf8');
  // هنگام ارتقای Plyr، فایل محلی و مسیر نسخه نیز باید به‌روز شوند.
  const plyrDist = dirname(require.resolve('plyr'));
  const { version } = JSON.parse(readFileSync(resolve(plyrDist, '../package.json'), 'utf8'));
  expect(options.iconUrl).toBe(`/vendor/plyr/${version}/plyr.svg`);
  expect(sprite).toBe(readFileSync(resolve(plyrDist, 'plyr.svg'), 'utf8'));
  const svg = new DOMParser().parseFromString(sprite, 'image/svg+xml');
  for (const icon of ['play', 'pause', 'volume', 'muted', 'rewind', 'fast-forward']) {
    expect(svg.getElementById(`plyr-${icon}`)).not.toBeNull();
  }
});
