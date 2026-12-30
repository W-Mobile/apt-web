import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MediaUpload } from './MediaUpload';
import { uploadData } from 'aws-amplify/storage';
import { readVideoDuration, waitForEncodedVideo } from './videoEncoding';

vi.mock('./videoEncoding', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./videoEncoding')>()),
  readVideoDuration: vi.fn(() => Promise.resolve(60)),
  waitForEncodedVideo: vi.fn(() => Promise.resolve('done')),
}));

vi.mock('aws-amplify/storage', () => ({
  uploadData: vi.fn(({ options }) => {
    if (options?.onProgress) {
      options.onProgress({ transferredBytes: 50, totalBytes: 100 });
      options.onProgress({ transferredBytes: 100, totalBytes: 100 });
    }
    return { result: Promise.resolve({ path: 'test-key' }) };
  }),
  getUrl: vi.fn(() => Promise.resolve({ url: new URL('https://s3.example.com/preview.jpg') })),
  getProperties: vi.fn(() => Promise.resolve({})),
}));

beforeEach(() => {
  vi.clearAllMocks();
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-preview-url');
  globalThis.URL.revokeObjectURL = vi.fn();
});

const defaultProps = {
  label: 'Video (.mp4)',
  accept: 'video/mp4',
  fileKeyPrefix: 'exercise_video/',
  onUpload: vi.fn(),
};

describe('MediaUpload', () => {
  it('renders label', () => {
    render(<MediaUpload {...defaultProps} />);
    expect(screen.getByText('Video (.mp4)')).toBeInTheDocument();
  });

  it('shows empty state with drop hint', () => {
    render(<MediaUpload {...defaultProps} />);
    expect(screen.getByText(/dra och släpp/i)).toBeInTheDocument();
    expect(screen.getByText(/bläddra/i)).toBeInTheDocument();
  });

  it('shows file name after selection', async () => {
    const file = new File(['video'], 'squat.mp4', { type: 'video/mp4' });
    render(<MediaUpload {...defaultProps} />);

    const input = screen.getByLabelText(/video/i) as HTMLInputElement;
    await userEvent.upload(input, file);

    await waitFor(() => {
      expect(screen.getByText('squat.mp4')).toBeInTheDocument();
    });
  });

  it('shows existing file from existingFileKey', () => {
    render(
      <MediaUpload {...defaultProps} existingFileKey="exercise_video/deadlift.mp4" />,
    );
    expect(screen.getByText('deadlift.mp4')).toBeInTheDocument();
    expect(screen.getByText('Befintlig fil')).toBeInTheDocument();
  });

  it('shows drag visual feedback on dragEnter for matching type', () => {
    render(<MediaUpload {...defaultProps} />);
    const dropZone = screen.getByRole('button');

    fireEvent.dragEnter(dropZone, {
      dataTransfer: { files: [], items: [{ type: 'video/mp4' }] },
    });

    expect(screen.getByText(/släpp filen här/i)).toBeInTheDocument();
  });

  it('does not show drag overlay for non-matching type', () => {
    render(<MediaUpload {...defaultProps} />);
    const dropZone = screen.getByRole('button');

    fireEvent.dragEnter(dropZone, {
      dataTransfer: { files: [], items: [{ type: 'image/png' }] },
    });

    expect(screen.queryByText(/släpp filen här/i)).not.toBeInTheDocument();
  });

  it('handles file drop', async () => {
    const onUpload = vi.fn();
    const file = new File(['video-data'], 'bench.mp4', { type: 'video/mp4' });

    render(<MediaUpload {...defaultProps} onUpload={onUpload} />);
    const dropZone = screen.getByRole('button');

    fireEvent.drop(dropZone, {
      dataTransfer: { files: [file] },
    });

    await waitFor(() => {
      expect(onUpload).toHaveBeenCalledWith('exercise_video/bench.mp4', expect.any(File));
    });
  });

  it('shows upload progress', async () => {
    const file = new File(['video-data'], 'squat.mp4', { type: 'video/mp4' });
    render(<MediaUpload {...defaultProps} />);

    const input = screen.getByLabelText(/video/i) as HTMLInputElement;
    await userEvent.upload(input, file);

    // After upload completes, file name should be shown
    await waitFor(() => {
      expect(screen.getByText('squat.mp4')).toBeInTheDocument();
    });
  });

  it('uploads file with empty MIME type when extension matches (drag-and-drop fallback)', async () => {
    const onUpload = vi.fn();
    const file = new File(['video-data'], 'squat.mp4', { type: '' });

    render(<MediaUpload {...defaultProps} onUpload={onUpload} />);
    const dropZone = screen.getByRole('button');

    fireEvent.drop(dropZone, {
      dataTransfer: { files: [file] },
    });

    await waitFor(() => {
      expect(onUpload).toHaveBeenCalledWith('exercise_video/squat.mp4', expect.any(File));
    });
  });

  it('shows error for invalid file type', async () => {
    const file = new File(['text'], 'notes.txt', { type: 'text/plain' });
    render(<MediaUpload {...defaultProps} />);

    const dropZone = screen.getByRole('button');
    fireEvent.drop(dropZone, {
      dataTransfer: { files: [file] },
    });

    expect(screen.getByText(/ogiltig filtyp/i)).toBeInTheDocument();
  });

  it('accepts MOV files when accept includes video/quicktime', async () => {
    const onUpload = vi.fn();
    const file = new File(['video-data'], 'workout.mov', { type: 'video/quicktime' });

    render(
      <MediaUpload
        label="Video (.mp4, .mov, .webm)"
        accept="video/mp4,video/quicktime,video/webm"
        fileKeyPrefix="exercise_video/"
        onUpload={onUpload}
      />,
    );

    const dropZone = screen.getByRole('button');
    fireEvent.drop(dropZone, {
      dataTransfer: { files: [file] },
    });

    await waitFor(() => {
      expect(onUpload).toHaveBeenCalledWith('exercise_video/workout.mov', expect.any(File));
    });
    expect(screen.queryByText(/ogiltig filtyp/i)).not.toBeInTheDocument();
  });

  it('accepts WebM files when accept includes video/webm', async () => {
    const onUpload = vi.fn();
    const file = new File(['video-data'], 'clip.webm', { type: 'video/webm' });

    render(
      <MediaUpload
        label="Video (.mp4, .mov, .webm)"
        accept="video/mp4,video/quicktime,video/webm"
        fileKeyPrefix="exercise_video/"
        onUpload={onUpload}
      />,
    );

    const dropZone = screen.getByRole('button');
    fireEvent.drop(dropZone, {
      dataTransfer: { files: [file] },
    });

    await waitFor(() => {
      expect(onUpload).toHaveBeenCalledWith('exercise_video/clip.webm', expect.any(File));
    });
    expect(screen.queryByText(/ogiltig filtyp/i)).not.toBeInTheDocument();
  });

  it('shows error for oversized file', async () => {
    const bigContent = new ArrayBuffer(11 * 1024 * 1024);
    const file = new File([bigContent], 'huge.png', { type: 'image/png' });

    render(
      <MediaUpload
        label="Poster-bild"
        accept="image/*"
        fileKeyPrefix="poster/"
        onUpload={vi.fn()}
        maxSizeMB={10}
      />,
    );

    const input = screen.getByLabelText(/poster/i) as HTMLInputElement;
    await userEvent.upload(input, file);

    expect(screen.getByText(/för stor/i)).toBeInTheDocument();
  });

  it('clears file on remove button click', async () => {
    const onUpload = vi.fn();
    render(
      <MediaUpload {...defaultProps} onUpload={onUpload} existingFileKey="exercise_video/old.mp4" />,
    );

    expect(screen.getByText('old.mp4')).toBeInTheDocument();

    const removeBtn = screen.getByLabelText('Ta bort fil');
    await userEvent.click(removeBtn);

    expect(onUpload).toHaveBeenCalledWith('');
    expect(screen.queryByText('old.mp4')).not.toBeInTheDocument();
  });

  it('shows image preview for image files', async () => {
    const file = new File(['img'], 'photo.png', { type: 'image/png' });

    render(
      <MediaUpload
        label="Poster-bild"
        accept="image/*"
        fileKeyPrefix="poster/"
        onUpload={vi.fn()}
      />,
    );

    const input = screen.getByLabelText(/poster/i) as HTMLInputElement;
    await userEvent.upload(input, file);

    await waitFor(() => {
      const img = screen.getByAltText('photo.png');
      expect(img).toBeInTheDocument();
      expect(img).toHaveAttribute('src', 'blob:mock-preview-url');
    });
  });

  it('shows video preview for existing video file', async () => {
    const { container } = render(
      <MediaUpload {...defaultProps} existingFileKey="exercise_video/squat.mp4" />,
    );

    await waitFor(() => {
      const video = container.querySelector('video');
      expect(video).toBeInTheDocument();
      expect(video).toHaveAttribute('src', 'https://s3.example.com/preview.jpg#t=0.001');
    });
    expect(screen.getByText('squat.mp4')).toBeInTheDocument();
  });

  it('shows image preview for existing image file', async () => {
    const { getUrl } = await import('aws-amplify/storage');
    (getUrl as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      url: new URL('https://s3.example.com/poster.webp'),
    });

    render(
      <MediaUpload
        label="Poster-bild"
        accept="image/*"
        fileKeyPrefix="poster/"
        onUpload={vi.fn()}
        existingFileKey="exercise_poster/photo.webp"
      />,
    );

    await waitFor(() => {
      const img = screen.getByAltText('photo.webp');
      expect(img).toBeInTheDocument();
      expect(img).toHaveAttribute('src', 'https://s3.example.com/poster.webp');
    });
  });

  it('falls back to icon if getUrl fails', async () => {
    const { getUrl } = await import('aws-amplify/storage');
    (getUrl as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('Access denied'));

    const { container } = render(
      <MediaUpload {...defaultProps} existingFileKey="exercise_video/squat.mp4" />,
    );

    // Should still show filename and not crash
    expect(screen.getByText('squat.mp4')).toBeInTheDocument();

    // After the rejected promise, no video element should appear
    await waitFor(() => {
      expect(container.querySelector('video')).not.toBeInTheDocument();
    });
  });

  describe('media expand', () => {
    it('expands image on click', async () => {
      const { container } = render(
        <MediaUpload
          label="Poster-bild"
          accept="image/*"
          fileKeyPrefix="poster/"
          onUpload={vi.fn()}
          existingFileKey="exercise_poster/photo.webp"
        />,
      );

      // Wait for preview to load
      await waitFor(() => {
        expect(screen.getByAltText('photo.webp')).toBeInTheDocument();
      });

      // Only the thumbnail image before expand
      expect(container.querySelectorAll('img')).toHaveLength(1);

      // Click expand button
      await userEvent.click(screen.getByLabelText('Förstora bild'));

      // Now there should be two images: thumbnail + expanded
      expect(container.querySelectorAll('img')).toHaveLength(2);
    });

    it('expands video player on click', async () => {
      const { container } = render(
        <MediaUpload {...defaultProps} existingFileKey="exercise_video/squat.mp4" />,
      );

      await waitFor(() => {
        expect(container.querySelector('video')).toBeInTheDocument();
      });

      // Only the thumbnail video before expand
      const videosBefore = container.querySelectorAll('video');
      expect(videosBefore).toHaveLength(1);
      expect(videosBefore[0]).not.toHaveAttribute('controls');

      // Click play button
      await userEvent.click(screen.getByLabelText('Spela video'));

      // Now there should be two videos: thumbnail + expanded with controls
      const videosAfter = container.querySelectorAll('video');
      expect(videosAfter).toHaveLength(2);
      expect(videosAfter[1]).toHaveAttribute('controls');
    });

    it('closes expanded view when file is cleared', async () => {
      const { container } = render(
        <MediaUpload {...defaultProps} onUpload={vi.fn()} existingFileKey="exercise_video/squat.mp4" />,
      );

      await waitFor(() => {
        expect(container.querySelector('video')).toBeInTheDocument();
      });

      // Expand
      await userEvent.click(screen.getByLabelText('Spela video'));
      expect(container.querySelectorAll('video')).toHaveLength(2);

      // Clear file
      await userEvent.click(screen.getByLabelText('Ta bort fil'));

      // Expanded view should be gone
      expect(container.querySelector('video')).not.toBeInTheDocument();
    });

    it('shows preview for newly uploaded video', async () => {
      const file = new File(['video-data'], 'squat.mp4', { type: 'video/mp4' });
      const { container } = render(<MediaUpload {...defaultProps} />);

      const input = screen.getByLabelText(/video/i) as HTMLInputElement;
      await userEvent.upload(input, file);

      await waitFor(() => {
        expect(screen.getByText('squat.mp4')).toBeInTheDocument();
      });

      expect(globalThis.URL.createObjectURL).toHaveBeenCalled();
      const video = container.querySelector('video');
      expect(video).toBeInTheDocument();
      expect(video).toHaveAttribute('src', 'blob:mock-preview-url#t=0.001');
    });
  });

  describe('undo bar', () => {
    it('shows undo bar with amber text after clearing existing file', () => {
      const onUpload = vi.fn();
      render(
        <MediaUpload {...defaultProps} onUpload={onUpload} existingFileKey="exercise_video/old.mp4" />,
      );

      fireEvent.click(screen.getByLabelText('Ta bort fil'));

      expect(screen.getByText(/borttagen/i)).toBeInTheDocument();
      expect(screen.getByText('Ångra')).toBeInTheDocument();
    });

    it('restores file on undo click', () => {
      const onUpload = vi.fn();
      render(
        <MediaUpload {...defaultProps} onUpload={onUpload} existingFileKey="exercise_video/old.mp4" />,
      );

      fireEvent.click(screen.getByLabelText('Ta bort fil'));
      expect(onUpload).toHaveBeenCalledWith('');

      fireEvent.click(screen.getByText('Ångra'));

      expect(screen.getByText('old.mp4')).toBeInTheDocument();
      // For existing files, undo sends '' so parent keeps passing existingFileKey
      expect(onUpload).toHaveBeenLastCalledWith('');
    });

    it('undo bar stays visible until undo or new upload', () => {
      render(
        <MediaUpload {...defaultProps} existingFileKey="exercise_video/old.mp4" />,
      );

      fireEvent.click(screen.getByLabelText('Ta bort fil'));

      // Undo bar should persist — no auto-dismiss
      expect(screen.getByText('Ångra')).toBeInTheDocument();
      expect(screen.getByText(/borttagen/i)).toBeInTheDocument();
    });

    it('hides undo bar when new file is uploaded', async () => {
      render(
        <MediaUpload {...defaultProps} existingFileKey="exercise_video/old.mp4" />,
      );

      fireEvent.click(screen.getByLabelText('Ta bort fil'));
      expect(screen.getByText(/borttagen/i)).toBeInTheDocument();

      const file = new File(['video'], 'new.mp4', { type: 'video/mp4' });
      const input = screen.getByLabelText(/video/i) as HTMLInputElement;
      await userEvent.upload(input, file);

      await waitFor(() => {
        expect(screen.queryByText(/borttagen/i)).not.toBeInTheDocument();
        expect(screen.getByText('new.mp4')).toBeInTheDocument();
      });
    });
  });
});

describe('MediaUpload with compressVideo', () => {
  const props = {
    label: 'Video',
    accept: 'video/mp4,video/quicktime,video/webm',
    fileKeyPrefix: 'exercise_video/',
    compressVideo: true,
  };

  function bigFile(name: string, mb: number) {
    const file = new File(['v'], name, { type: 'video/quicktime' });
    Object.defineProperty(file, 'size', { value: mb * 1024 * 1024 });
    return file;
  }

  beforeEach(() => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('abcd1234-0000-0000-0000-000000000000');
  });

  it('uploads to exercise_uploads and reports the final mp4 key', async () => {
    const onUpload = vi.fn();
    render(<MediaUpload {...props} onUpload={onUpload} />);

    await userEvent.upload(screen.getByLabelText('Video'), bigFile('Knäböj.MOV', 1));

    await waitFor(() => {
      expect(onUpload).toHaveBeenCalledWith('exercise_video/knaboj-abcd1234.mp4', expect.any(File));
    });
    expect(uploadData).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'exercise_uploads/knaboj-abcd1234.mov' }),
    );
  });

  it('verifies the upload with a CRC32 checksum, since admins cannot HEAD *_uploads/', async () => {
    render(<MediaUpload {...props} onUpload={vi.fn()} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 1)] } });

    await waitFor(() =>
      expect(uploadData).toHaveBeenCalledWith(
        expect.objectContaining({ options: expect.objectContaining({ checksumAlgorithm: 'crc-32' }) }),
      ),
    );
  });

  it('accepts a 600 MB video', async () => {
    const onUpload = vi.fn();
    render(<MediaUpload {...props} onUpload={onUpload} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 600)] } });

    await waitFor(() => expect(onUpload).toHaveBeenCalled());
  });

  it('rejects a video over 600 MB', async () => {
    render(<MediaUpload {...props} onUpload={vi.fn()} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 601)] } });

    expect(await screen.findByText(/max 600 MB/)).toBeInTheDocument();
    expect(uploadData).not.toHaveBeenCalled();
  });

  it('rejects a video longer than 7 minutes', async () => {
    vi.mocked(readVideoDuration).mockResolvedValueOnce(7 * 60 + 1);
    render(<MediaUpload {...props} onUpload={vi.fn()} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 10)] } });

    expect(await screen.findByText(/max 7 min/)).toBeInTheDocument();
    expect(uploadData).not.toHaveBeenCalled();
  });

  it('keeps the 100 MB limit for videos that are not compressed', () => {
    render(<MediaUpload {...props} compressVideo={false} onUpload={vi.fn()} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 101)] } });

    expect(screen.getByText(/max 100 MB/)).toBeInTheDocument();
  });

  it('waits for the upload to finish and shows an error when it fails', async () => {
    const onUpload = vi.fn();
    vi.mocked(uploadData).mockReturnValueOnce({
      result: Promise.reject(new Error('network')),
    } as unknown as ReturnType<typeof uploadData>);
    render(<MediaUpload {...props} onUpload={onUpload} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 1)] } });

    expect(await screen.findByText(/uppladdningen misslyckades/i)).toBeInTheDocument();
    expect(onUpload).not.toHaveBeenCalled();
  });

  it('shows a compressing state until the mp4 exists', async () => {
    let finish: (r: 'done') => void = () => {};
    vi.mocked(waitForEncodedVideo).mockReturnValueOnce(new Promise((r) => { finish = r; }));
    render(<MediaUpload {...props} onUpload={vi.fn()} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 1)] } });

    expect(await screen.findByText(/komprimerar video/i)).toBeInTheDocument();
    finish('done');
    await waitFor(() => expect(screen.queryByText(/komprimerar video/i)).not.toBeInTheDocument());
    expect(screen.getByText(/videon är komprimerad/i)).toBeInTheDocument();
  });

  it('shows an error when compression times out', async () => {
    vi.mocked(waitForEncodedVideo).mockResolvedValueOnce('timeout');
    render(<MediaUpload {...props} onUpload={vi.fn()} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 1)] } });

    expect(await screen.findByText(/komprimeringen misslyckades/i)).toBeInTheDocument();
  });

  it('lets the admin check again after a timeout and shows done when the mp4 exists', async () => {
    vi.mocked(waitForEncodedVideo).mockResolvedValueOnce('timeout').mockResolvedValueOnce('done');
    render(<MediaUpload {...props} onUpload={vi.fn()} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 1)] } });
    fireEvent.click(await screen.findByRole('button', { name: /kontrollera igen/i }));

    expect(await screen.findByText(/videon är komprimerad/i)).toBeInTheDocument();
    expect(screen.queryByText(/komprimeringen misslyckades/i)).not.toBeInTheDocument();
    expect(waitForEncodedVideo).toHaveBeenCalledTimes(2);
  });

  it('reports the compression status to the parent', async () => {
    const onEncodeStatusChange = vi.fn();
    vi.mocked(waitForEncodedVideo).mockResolvedValueOnce('timeout');
    render(<MediaUpload {...props} onUpload={vi.fn()} onEncodeStatusChange={onEncodeStatusChange} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 1)] } });

    await waitFor(() => expect(onEncodeStatusChange).toHaveBeenLastCalledWith('failed'));
    expect(onEncodeStatusChange).toHaveBeenCalledWith('compressing');
  });

  it('does not wait for compression when compressVideo is off', async () => {
    const onUpload = vi.fn();
    render(<MediaUpload {...props} compressVideo={false} onUpload={onUpload} />);

    fireEvent.drop(screen.getByRole('button'), { dataTransfer: { files: [bigFile('a.mov', 1)] } });

    await waitFor(() => expect(onUpload).toHaveBeenCalledWith('exercise_video/a.mov', expect.any(File)));
    expect(waitForEncodedVideo).not.toHaveBeenCalled();
  });
});
