import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ExerciseForm } from './ExerciseForm';

const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockGet = vi.fn();
const mockDelete = vi.fn();
const mockNavigate = vi.fn();

const mockLinkVideo = vi.fn();
const mockLinkPoster = vi.fn();
const mockGetVideoMedia = vi.fn();
const mockGetPosterMedia = vi.fn();
const mockListAllTags = vi.fn();

vi.mock('./exercise-api', () => ({
  createExercise: (...args: unknown[]) => mockCreate(...args),
  updateExercise: (...args: unknown[]) => mockUpdate(...args),
  getExercise: (...args: unknown[]) => mockGet(...args),
  deleteExercise: (...args: unknown[]) => mockDelete(...args),
  linkExerciseVideo: (...args: unknown[]) => mockLinkVideo(...args),
  linkExercisePoster: (...args: unknown[]) => mockLinkPoster(...args),
  getExerciseVideoMedia: (...args: unknown[]) => mockGetVideoMedia(...args),
  getExercisePosterMedia: (...args: unknown[]) => mockGetPosterMedia(...args),
  listAllTags: (...args: unknown[]) => mockListAllTags(...args),
}));

let mockVideoKey: string | null = null;

vi.mock('../components/MediaUpload', () => ({
  MediaUpload: ({ label, onUpload, onEncodeStatusChange }: {
    label: string;
    onUpload: (key: string, file?: File) => void;
    onEncodeStatusChange?: (status: string) => void;
  }) => (
    <div>
      <span>{label}</span>
      {onEncodeStatusChange && (
        <>
          <button type="button" onClick={() => onEncodeStatusChange('compressing')}>Börja komprimera</button>
          <button type="button" onClick={() => onEncodeStatusChange('done')}>Komprimering klar</button>
        </>
      )}
      <button onClick={() => {
        if (label.startsWith('Video')) {
          onUpload(mockVideoKey ?? `test_${label}_key`, new File(['video'], 'test.mp4', { type: 'video/mp4' }));
        } else {
          onUpload(`test_${label}_key`);
        }
      }} data-testid={`upload-${label}`}>Upload {label}</button>
    </div>
  ),
}));

vi.mock('../utils/extractVideoFrame', () => ({
  extractVideoFrame: vi.fn(),
}));

vi.mock('aws-amplify/storage', () => ({
  uploadData: vi.fn(() => ({ result: Promise.resolve({ path: 'test-poster-key' }) })),
  getUrl: vi.fn(() => Promise.resolve({ url: new URL('https://example.com/file') })),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../contexts/NavigationGuardContext', () => ({
  useNavigationGuard: () => ({
    navigate: mockNavigate,
    setDirty: vi.fn(),
  }),
}));

vi.mock('../hooks/useFormDirtyTracking', () => ({
  useFormDirtyTracking: vi.fn(() => false),
}));

// Stub the category picker and auto-select a category so the mandatory-category
// guard passes, mirroring a user picking one from the segmented control.
vi.mock('../components/CategorySelect', async () => {
  const { useEffect } = await vi.importActual<typeof import('react')>('react');
  return {
    CategorySelect: ({ value, onChange }: { value: string | null; onChange: (id: string) => void }) => {
      useEffect(() => { if (!value) onChange('cat-1'); }, [value, onChange]);
      return <div data-testid="category-select" />;
    },
  };
});

describe('ExerciseForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetVideoMedia.mockResolvedValue(null);
    mockGetPosterMedia.mockResolvedValue(null);
    mockListAllTags.mockResolvedValue([]);
  });

  it('renders empty form for creating a new exercise', () => {
    render(
      <MemoryRouter initialEntries={['/admin/exercises/new']}>
        <Routes>
          <Route path="/admin/exercises/new" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByLabelText(/namn/i)).toHaveValue('');
    expect(screen.getByLabelText(/utrustning/i)).toHaveValue('');
    expect(screen.getByRole('button', { name: /spara/i })).toBeInTheDocument();
  });

  it('warns but still allows saving while the video is compressing', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/exercises/new']}>
        <Routes>
          <Route path="/admin/exercises/new" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText(/komprimeras fortfarande/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /börja komprimera/i }));

    expect(screen.getByText(/komprimeras fortfarande/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^spara$/i })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: /komprimering klar/i }));
    expect(screen.queryByText(/komprimeras fortfarande/i)).not.toBeInTheDocument();
  });

  it('submits new exercise and navigates back', async () => {
    mockCreate.mockResolvedValue({ id: 'new-id', name: 'Squat', equipment: 'Barbell' });

    render(
      <MemoryRouter initialEntries={['/admin/exercises/new']}>
        <Routes>
          <Route path="/admin/exercises/new" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.type(screen.getByLabelText(/namn/i), 'Squat');
    await userEvent.type(screen.getByLabelText(/utrustning/i), 'Barbell');
    await userEvent.click(screen.getByRole('button', { name: /spara/i }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        name: 'Squat',
        equipment: 'Barbell',
      }));
    });
    expect(mockNavigate).toHaveBeenCalledWith('/admin/exercises');
  });

  it('loads existing exercise for editing', async () => {
    mockGet.mockResolvedValue({
      id: '1', name: 'Squat', description: 'Deep squat', equipment: 'Barbell',
      tags: null, isVisibleInDiscover: true,
    });

    render(
      <MemoryRouter initialEntries={['/admin/exercises/1']}>
        <Routes>
          <Route path="/admin/exercises/:id" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/namn/i)).toHaveValue('Squat');
    });
    expect(screen.getByLabelText(/utrustning/i)).toHaveValue('Barbell');
    expect(screen.getByLabelText(/beskrivning/i)).toHaveValue('Deep squat');
  });

  it('visar befintliga taggar som chips när en exercise laddas', async () => {
    mockGet.mockResolvedValue({
      id: '1', name: 'Squat', description: 'Deep squat', equipment: 'Barbell',
      tags: ['legs', 'core'], isVisibleInDiscover: true,
    });

    render(
      <MemoryRouter initialEntries={['/admin/exercises/1']}>
        <Routes>
          <Route path="/admin/exercises/:id" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Legs')).toBeInTheDocument();
    });
    expect(screen.getByText('Core')).toBeInTheDocument();
  });

  it('skickar normaliserade taggar vid uppdatering', async () => {
    mockGet.mockResolvedValue({
      id: '1', name: 'Squat', description: 'Deep squat', equipment: 'Barbell',
      tags: ['Legs', 'Core'], isVisibleInDiscover: true,
    });
    mockUpdate.mockResolvedValue({ id: '1', name: 'Squat' });

    render(
      <MemoryRouter initialEntries={['/admin/exercises/1']}>
        <Routes>
          <Route path="/admin/exercises/:id" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/namn/i)).toHaveValue('Squat');
    });
    await userEvent.click(screen.getByRole('button', { name: /spara/i }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        id: '1',
        tags: ['legs', 'core'],
      }));
    });
  });

  it('skickar en nyskapad tagg vid create', async () => {
    mockCreate.mockResolvedValue({ id: 'new-id', name: 'Squat', equipment: 'Barbell' });

    render(
      <MemoryRouter initialEntries={['/admin/exercises/new']}>
        <Routes>
          <Route path="/admin/exercises/new" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.type(screen.getByLabelText(/namn/i), 'Squat');
    await userEvent.type(screen.getByLabelText(/utrustning/i), 'Barbell');
    await userEvent.type(screen.getByPlaceholderText(/sök eller skapa/i), 'Mobility{Enter}');
    await userEvent.click(screen.getByRole('button', { name: /spara/i }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        name: 'Squat',
        tags: ['mobility'],
      }));
    });
  });

  it('links media when uploading video and poster on new exercise', async () => {
    mockCreate.mockResolvedValue({ id: 'new-id', name: 'Squat', equipment: 'Barbell' });
    mockLinkVideo.mockResolvedValue(undefined);
    mockLinkPoster.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/admin/exercises/new']}>
        <Routes>
          <Route path="/admin/exercises/new" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.type(screen.getByLabelText(/namn/i), 'Squat');
    await userEvent.type(screen.getByLabelText(/utrustning/i), 'Barbell');
    await userEvent.click(screen.getByTestId('upload-Video (.mp4, .mov, .webm)'));
    await userEvent.click(screen.getByTestId('upload-Poster-bild'));
    await userEvent.click(screen.getByRole('button', { name: /spara/i }));

    await waitFor(() => {
      expect(mockLinkVideo).toHaveBeenCalledWith('new-id', 'test_Video (.mp4, .mov, .webm)_key');
    });
    expect(mockLinkPoster).toHaveBeenCalledWith('new-id', 'test_Poster-bild_key');
  });

  it('updates existing exercise on submit', async () => {
    mockGet.mockResolvedValue({
      id: '1', name: 'Squat', description: 'Deep squat', equipment: 'Barbell',
      tags: null, isVisibleInDiscover: true,
    });
    mockUpdate.mockResolvedValue({ id: '1', name: 'Back Squat' });

    render(
      <MemoryRouter initialEntries={['/admin/exercises/1']}>
        <Routes>
          <Route path="/admin/exercises/:id" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/namn/i)).toHaveValue('Squat');
    });

    await userEvent.clear(screen.getByLabelText(/namn/i));
    await userEvent.type(screen.getByLabelText(/namn/i), 'Back Squat');
    await userEvent.click(screen.getByRole('button', { name: /spara/i }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        id: '1',
        name: 'Back Squat',
      }));
    });
  });

  it('auto-generates poster when video is uploaded and no poster exists', async () => {
    const { extractVideoFrame } = await import('../utils/extractVideoFrame');
    const fakeBlob = new Blob(['poster'], { type: 'image/jpeg' });
    vi.mocked(extractVideoFrame).mockResolvedValue(fakeBlob);

    mockCreate.mockResolvedValue({ id: 'new-id', name: 'Squat', equipment: 'Barbell' });
    mockLinkPoster.mockResolvedValue(undefined);
    mockLinkVideo.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/admin/exercises/new']}>
        <Routes>
          <Route path="/admin/exercises/new" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.type(screen.getByLabelText(/namn/i), 'Squat');
    await userEvent.type(screen.getByLabelText(/utrustning/i), 'Barbell');
    await userEvent.click(screen.getByTestId('upload-Video (.mp4, .mov, .webm)'));

    await waitFor(() => {
      expect(extractVideoFrame).toHaveBeenCalled();
    });

    await userEvent.click(screen.getByRole('button', { name: /spara/i }));

    await waitFor(() => {
      expect(mockLinkPoster).toHaveBeenCalledWith('new-id', expect.stringContaining('exercise_poster/'));
    });
  });

  it('falls back to the compression Lambda poster when no frame can be extracted', async () => {
    const { extractVideoFrame } = await import('../utils/extractVideoFrame');
    vi.mocked(extractVideoFrame).mockRejectedValue(new Error('HEVC not supported'));
    mockVideoKey = 'exercise_video/squat-ab12.mp4';

    mockCreate.mockResolvedValue({ id: 'new-id', name: 'Squat', equipment: 'Barbell' });
    mockLinkPoster.mockResolvedValue(undefined);
    mockLinkVideo.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/admin/exercises/new']}>
        <Routes>
          <Route path="/admin/exercises/new" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.type(screen.getByLabelText(/namn/i), 'Squat');
    await userEvent.type(screen.getByLabelText(/utrustning/i), 'Barbell');
    await userEvent.click(screen.getByTestId('upload-Video (.mp4, .mov, .webm)'));
    await waitFor(() => expect(extractVideoFrame).toHaveBeenCalled());

    await userEvent.click(screen.getByRole('button', { name: /spara/i }));

    await waitFor(() => {
      expect(mockLinkPoster).toHaveBeenCalledWith('new-id', 'exercise_poster/squat-ab12.jpg');
    });
    mockVideoKey = null;
  });

  it('re-generates poster when a new video replaces the previous one', async () => {
    const { extractVideoFrame } = await import('../utils/extractVideoFrame');
    const fakeBlob = new Blob(['poster'], { type: 'image/jpeg' });
    vi.mocked(extractVideoFrame).mockResolvedValue(fakeBlob);

    mockCreate.mockResolvedValue({ id: 'new-id', name: 'Squat', equipment: 'Barbell' });
    mockLinkPoster.mockResolvedValue(undefined);
    mockLinkVideo.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/admin/exercises/new']}>
        <Routes>
          <Route path="/admin/exercises/new" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.type(screen.getByLabelText(/namn/i), 'Squat');
    await userEvent.type(screen.getByLabelText(/utrustning/i), 'Barbell');

    // Upload first video — triggers auto-poster
    await userEvent.click(screen.getByTestId('upload-Video (.mp4, .mov, .webm)'));
    await waitFor(() => {
      expect(extractVideoFrame).toHaveBeenCalledTimes(1);
    });

    // Upload second video — should trigger a NEW auto-poster
    await userEvent.click(screen.getByTestId('upload-Video (.mp4, .mov, .webm)'));
    await waitFor(() => {
      expect(extractVideoFrame).toHaveBeenCalledTimes(2);
    });
  });

  it('does NOT auto-generate poster when poster already uploaded manually', async () => {
    const { extractVideoFrame } = await import('../utils/extractVideoFrame');
    vi.mocked(extractVideoFrame).mockResolvedValue(new Blob(['poster'], { type: 'image/jpeg' }));

    mockCreate.mockResolvedValue({ id: 'new-id', name: 'Squat', equipment: 'Barbell' });

    render(
      <MemoryRouter initialEntries={['/admin/exercises/new']}>
        <Routes>
          <Route path="/admin/exercises/new" element={<ExerciseForm />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.type(screen.getByLabelText(/namn/i), 'Squat');
    await userEvent.type(screen.getByLabelText(/utrustning/i), 'Barbell');

    // Upload poster FIRST
    await userEvent.click(screen.getByTestId('upload-Poster-bild'));
    // Then upload video
    await userEvent.click(screen.getByTestId('upload-Video (.mp4, .mov, .webm)'));

    expect(extractVideoFrame).not.toHaveBeenCalled();
  });
});
