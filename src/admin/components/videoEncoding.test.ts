import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  waitForEncodedVideo,
  MAX_ENCODED_VIDEO_MB,
  MAX_ENCODED_VIDEO_SECONDS,
  encodedVideoKeys,
  encodedPosterKey,
} from './videoEncoding';

describe('encodedVideoKeys', () => {
  it('uploads exercise videos to exercise_uploads and expects an mp4 in exercise_video', () => {
    expect(encodedVideoKeys('exercise_video/', 'squat.mov', 'a1b2')).toEqual({
      uploadKey: 'exercise_uploads/squat-a1b2.mov',
      finalKey: 'exercise_video/squat-a1b2.mp4',
    });
  });

  it('uploads post videos to post_uploads and expects an mp4 in post_media', () => {
    expect(encodedVideoKeys('post_media/', 'intro.webm', 'id')).toEqual({
      uploadKey: 'post_uploads/intro-id.webm',
      finalKey: 'post_media/intro-id.mp4',
    });
  });

  it('makes names with spaces, åäö, dots and symbols safe for S3 events', () => {
    expect(encodedVideoKeys('exercise_video/', 'Knäböj Övning v2.1 & #3.MOV', 'x')?.uploadKey).toBe(
      'exercise_uploads/knaboj-ovning-v2-1-3-x.mov',
    );
  });

  it('falls back to "video" when nothing usable is left of the name', () => {
    expect(encodedVideoKeys('exercise_video/', '###.mp4', 'x')?.finalKey).toBe(
      'exercise_video/video-x.mp4',
    );
  });

  it('returns null for prefixes that are not encoded', () => {
    expect(encodedVideoKeys('exercise_poster/', 'a.jpg', 'x')).toBeNull();
  });
});

describe('limits', () => {
  it('allows 600 MB and 7 minutes', () => {
    expect(MAX_ENCODED_VIDEO_MB).toBe(600);
    expect(MAX_ENCODED_VIDEO_SECONDS).toBe(7 * 60);
  });
});

describe('waitForEncodedVideo', () => {
  afterEach(() => vi.useRealTimers());

  it('resolves "done" once the final file exists', async () => {
    vi.useFakeTimers();
    const exists = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    const result = waitForEncodedVideo(exists, { intervalMs: 1000, timeoutMs: 10_000 });
    await vi.advanceTimersByTimeAsync(1000);

    await expect(result).resolves.toBe('done');
    expect(exists).toHaveBeenCalledTimes(2);
  });

  it('resolves "timeout" when the file never shows up', async () => {
    vi.useFakeTimers();
    const exists = vi.fn().mockResolvedValue(false);

    const result = waitForEncodedVideo(exists, { intervalMs: 1000, timeoutMs: 3000 });
    await vi.advanceTimersByTimeAsync(3000);

    await expect(result).resolves.toBe('timeout');
  });

  it('resolves "aborted" and stops polling when aborted', async () => {
    vi.useFakeTimers();
    const exists = vi.fn().mockResolvedValue(false);
    const controller = new AbortController();

    const result = waitForEncodedVideo(exists, {
      intervalMs: 1000,
      timeoutMs: 10_000,
      signal: controller.signal,
    });
    controller.abort();
    await vi.advanceTimersByTimeAsync(5000);

    await expect(result).resolves.toBe('aborted');
    expect(exists).toHaveBeenCalledTimes(1);
  });
});

describe('encodedPosterKey', () => {
  it('points at the poster the Lambda writes for an exercise video', () => {
    expect(encodedPosterKey('exercise_video/squat-ab12.mp4')).toBe('exercise_poster/squat-ab12.jpg');
  });

  it('points at the poster the Lambda writes for a post video', () => {
    expect(encodedPosterKey('post_media/intro-ab12.mp4')).toBe('post_poster/intro-ab12.jpg');
  });

  it('returns null for keys the Lambda does not produce', () => {
    expect(encodedPosterKey('program_poster/a.jpg')).toBeNull();
  });
});
