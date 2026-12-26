import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';

const execFileAsync = promisify(execFile);

export interface ProbedMediaInfo {
  width?: number;
  height?: number;
  duration?: number;
}

export async function probeMedia(filePath: string): Promise<ProbedMediaInfo> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 15000 }
    );
    const data = JSON.parse(stdout) as {
      streams?: Array<{ codec_type?: string; width?: number; height?: number; duration?: string }>;
      format?: { duration?: string };
    };
    const videoStream = data.streams?.find((s) => s.codec_type === 'video');
    const durationRaw =
      data.format?.duration ||
      videoStream?.duration ||
      data.streams?.find((s) => s.duration)?.duration;
    const duration = durationRaw ? Math.max(1, Math.round(Number(durationRaw))) : undefined;
    return {
      width: videoStream?.width,
      height: videoStream?.height,
      duration: Number.isFinite(duration) ? duration : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Generates a lightweight WebP display thumbnail (max 1440px) beside the original image using ffmpeg.
 * Skips animated GIFs, SVGs, or already-tiny WebP files; keeps the thumbnail only when smaller than original.
 */
export async function generateImageWebpThumb(filePath: string): Promise<string | undefined> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.gif' || ext === '.svg') return undefined;

  let origSize = 0;
  try {
    const st = await fs.stat(filePath);
    origSize = st.size;
  } catch {
    return undefined;
  }
  if (ext === '.webp' && origSize < 80 * 1024) return undefined;

  const thumbPath = `${filePath}.thumb.webp`;
  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        filePath,
        '-vf',
        "scale='min(1440,iw)':'min(1440,ih)':force_original_aspect_ratio=decrease",
        '-c:v',
        'libwebp',
        '-quality',
        '82',
        '-frames:v',
        '1',
        thumbPath,
      ],
      { timeout: 30000 }
    );
    const thumbStat = await fs.stat(thumbPath);
    if (thumbStat.size > 0 && thumbStat.size < origSize) {
      return thumbPath;
    }
    await fs.unlink(thumbPath).catch(() => {});
    return undefined;
  } catch {
    await fs.unlink(thumbPath).catch(() => {});
    return undefined;
  }
}

/**
 * Remuxes MP4 with +faststart for instant web Range streaming and extracts a silent poster frame.
 */
export async function processUploadedVideo(filePath: string): Promise<{
  posterPath?: string;
  duration?: number;
  width?: number;
  height?: number;
}> {
  const info = await probeMedia(filePath);
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.mp4' || ext === '.mov' || ext === '.m4v') {
    const fastTmp = `${filePath}.faststart.mp4`;
    try {
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', filePath, '-c', 'copy', '-movflags', '+faststart', fastTmp],
        { timeout: 60000 }
      );
      await fs.rename(fastTmp, filePath);
    } catch {
      await fs.unlink(fastTmp).catch(() => {});
    }
  }

  const seekSec = info.duration ? Math.min(1.0, Math.max(0.1, info.duration * 0.2)) : 0.2;
  const posterPath = `${filePath}.poster.jpg`;
  let hasPoster = false;

  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-ss',
        seekSec.toFixed(2),
        '-i',
        filePath,
        '-frames:v',
        '1',
        '-q:v',
        '2',
        posterPath,
      ],
      { timeout: 25000 }
    );
    const stat = await fs.stat(posterPath);
    hasPoster = stat.size > 0;
  } catch {
    hasPoster = false;
  }

  return {
    posterPath: hasPoster ? posterPath : undefined,
    duration: info.duration,
    width: info.width,
    height: info.height,
  };
}

/**
 * Extracts keyframe JPEG buffers (base64) from a video for multimodal LLM vision comprehension.
 */
export async function extractVideoKeyframesBase64(
  filePath: string,
  frameCount = 3
): Promise<Array<{ mimeType: string; data: string }>> {
  const info = await probeMedia(filePath);
  const duration = info.duration || 6;
  const frames: Array<{ mimeType: string; data: string }> = [];

  for (let i = 0; i < frameCount; i++) {
    const ratio = (i + 0.5) / frameCount;
    const t = Math.max(0.1, Math.min(duration - 0.1, duration * ratio));
    try {
      const { stdout } = await execFileAsync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-ss',
          t.toFixed(2),
          '-i',
          filePath,
          '-frames:v',
          '1',
          '-vf',
          'scale=768:-2',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          '-q:v',
          '4',
          'pipe:1',
        ],
        { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024, timeout: 15000 }
      );
      if (stdout && stdout.length > 0) {
        frames.push({
          mimeType: 'image/jpeg',
          data: stdout.toString('base64'),
        });
      }
    } catch {
      // Ignore single frame failure
    }
  }
  return frames;
}

/**
 * Normalizes uploaded/recorded audio (e.g. browser webm/ogg) if needed and extracts
 * 44 ink-waveform peak percentages [22..94] via 8kHz mono PCM downsampling.
 */
export async function extractAudioPeaks44(
  filePath: string
): Promise<{ duration: number; peaks: number[]; normalizedPath: string }> {
  let workingPath = filePath;
  const ext = path.extname(filePath).toLowerCase();

  // Transcode webm/ogg recordings to universal AAC (.m4a) so Safari/iOS/Desktop all play seamlessly
  if (ext === '.webm' || ext === '.ogg') {
    const m4aPath = filePath.replace(/\.(webm|ogg)$/i, '.m4a');
    try {
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', filePath, '-vn', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', m4aPath],
        { timeout: 45000 }
      );
      await fs.unlink(filePath).catch(() => {});
      workingPath = m4aPath;
    } catch {
      workingPath = filePath;
    }
  }

  const info = await probeMedia(workingPath);
  const fallbackPeaks = [
    30, 48, 68, 42, 82, 55, 34, 74, 90, 60, 38, 52, 85, 64, 44, 28, 70, 92, 58, 36, 76, 62,
    40, 84, 50, 32, 66, 88, 46, 72, 54, 30, 78, 60, 42, 86, 52, 36, 68, 48, 74, 40, 56, 28,
  ];

  try {
    const { stdout } = await execFileAsync(
      'ffmpeg',
      ['-v', 'error', '-i', workingPath, '-ac', '1', '-ar', '4000', '-f', 's16le', 'pipe:1'],
      { encoding: 'buffer', maxBuffer: 24 * 1024 * 1024, timeout: 25000 }
    );

    const sampleCount = Math.floor(stdout.length / 2);
    if (sampleCount < 44) {
      return {
        duration: info.duration || 10,
        peaks: fallbackPeaks,
        normalizedPath: workingPath,
      };
    }

    const bucketSize = Math.floor(sampleCount / 44);
    const rmsValues: number[] = [];

    for (let b = 0; b < 44; b++) {
      const start = b * bucketSize;
      const end = b === 43 ? sampleCount : start + bucketSize;
      let sumSq = 0;
      const count = Math.max(1, end - start);
      for (let i = start; i < end; i++) {
        const sample = stdout.readInt16LE(i * 2) / 32768;
        sumSq += sample * sample;
      }
      rmsValues.push(Math.sqrt(sumSq / count));
    }

    const maxRms = Math.max(...rmsValues, 0.001);
    const peaks = rmsValues.map((v) => {
      const norm = Math.pow(v / maxRms, 0.65); // Gentle perceptual curve
      return Math.round(24 + norm * 68);
    });

    const decodedDuration = Math.max(1, Math.round(sampleCount / 4000));

    // Repair corrupted FLAC STREAMINFO.total_samples headers (e.g. from `ffmpeg -t -c copy` trims)
    // losslessly so both our waveform card and browser <audio> players report the true duration.
    if (ext === '.flac' && info.duration && Math.abs(info.duration - decodedDuration) > 2) {
      const fixedTmp = `${workingPath}.fixed.flac`;
      try {
        await execFileAsync(
          'ffmpeg',
          ['-y', '-v', 'error', '-i', workingPath, '-map_metadata', '0', '-c:a', 'flac', fixedTmp],
          { timeout: 45000 }
        );
        await fs.rename(fixedTmp, workingPath);
      } catch (err) {
        console.warn('FLAC header repair failed:', (err as Error)?.message);
        await fs.unlink(fixedTmp).catch((e) => console.warn('cleanup tmp flac failed:', e));
      }
    }

    return {
      duration: decodedDuration,
      peaks,
      normalizedPath: workingPath,
    };
  } catch {
    return {
      duration: info.duration || 15,
      peaks: fallbackPeaks,
      normalizedPath: workingPath,
    };
  }
}
