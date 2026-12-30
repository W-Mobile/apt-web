// Admin videos go through the backend's on-upload Lambda, which compresses them
// (ffmpeg → 720p H.264 .mp4) and writes the result to the final folder.

export const MAX_ENCODED_VIDEO_MB = 600;
// The Lambda has a hard 15 min timeout and encodes at ~0.5× real time.
export const MAX_ENCODED_VIDEO_SECONDS = 7 * 60;

const UPLOAD_PREFIX_FOR_FINAL: Record<string, string> = {
  'exercise_video/': 'exercise_uploads/',
  'post_media/': 'post_uploads/',
};

const POSTER_PREFIX_FOR_FINAL: Record<string, string> = {
  'exercise_video/': 'exercise_poster/',
  'post_media/': 'post_poster/',
};

// The Lambda also writes a poster (<name>.jpg) next to the compressed video.
export function encodedPosterKey(finalKey: string): string | null {
  const slash = finalKey.indexOf('/') + 1;
  const posterPrefix = POSTER_PREFIX_FOR_FINAL[finalKey.slice(0, slash)];
  if (!posterPrefix) return null;
  return posterPrefix + finalKey.slice(slash).replace(/\.[^.]+$/, '.jpg');
}

function slugify(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'video';
}

export function encodedVideoKeys(
  finalPrefix: string,
  fileName: string,
  id: string,
): { uploadKey: string; finalKey: string } | null {
  const uploadPrefix = UPLOAD_PREFIX_FOR_FINAL[finalPrefix];
  if (!uploadPrefix) return null;

  const dot = fileName.lastIndexOf('.');
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot + 1).toLowerCase() : 'mp4';
  const name = `${slugify(base)}-${id}`;

  return {
    uploadKey: `${uploadPrefix}${name}.${ext}`,
    finalKey: `${finalPrefix}${name}.mp4`,
  };
}

// Resolves the video's length in seconds, or null if the browser cannot read it
// (then the upload is allowed and the Lambda timeout is the backstop).
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}

export const ENCODE_POLL_INTERVAL_MS = 15_000;
// Lambda timeout (15 min) plus margin for upload trigger and S3 writes.
export const ENCODE_TIMEOUT_MS = 20 * 60_000;

export type EncodeWaitResult = 'done' | 'timeout' | 'aborted';

// Polls until the compressed file exists. The Lambda leaves no other trace on failure,
// so a timeout is how a failed encode shows up.
export async function waitForEncodedVideo(
  exists: () => Promise<boolean>,
  {
    intervalMs = ENCODE_POLL_INTERVAL_MS,
    timeoutMs = ENCODE_TIMEOUT_MS,
    signal,
  }: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<EncodeWaitResult> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (signal?.aborted) return 'aborted';
    if (await exists()) return 'done';
    if (signal?.aborted) return 'aborted';
    if (Date.now() + intervalMs > deadline) return 'timeout';
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, intervalMs);
      signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
    });
  }
}
