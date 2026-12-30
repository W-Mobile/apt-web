import { useState, useEffect, FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  getExercise, createExercise, updateExercise, deleteExercise,
  getExerciseVideoMedia, getExercisePosterMedia,
  linkExerciseVideo, linkExercisePoster, listAllTags,
} from './exercise-api';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MediaUpload } from '../components/MediaUpload';
import { TagSelect } from '../components/TagSelect';
import { CategorySelect } from '../components/CategorySelect';
import { encodedPosterKey } from '../components/videoEncoding';
import { getDefaultCategoryId } from '../categories/category-api';
import { PublishToggle } from '../components/PublishControls';
import { normalizeTags, sortTagsForCompare } from '../utils/tags';
import { useNavigationGuard } from '../contexts/NavigationGuardContext';
import { useFormDirtyTracking } from '../hooks/useFormDirtyTracking';
import { extractVideoFrame } from '../utils/extractVideoFrame';
import { uploadData } from 'aws-amplify/storage';

export function ExerciseForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { navigate: guardedNavigate, setDirty } = useNavigationGuard();
  const isNew = id === 'new' || !id;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [equipment, setEquipment] = useState('');
  const [categoryID, setCategoryID] = useState<string | null>(null);
  const [isPublished, setIsPublished] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [videoCompressing, setVideoCompressing] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [videoFileKey, setVideoFileKey] = useState<string | null>(null);
  const [posterFileKey, setPosterFileKey] = useState<string | null>(null);
  const [existingVideoKey, setExistingVideoKey] = useState<string | null>(null);
  const [existingPosterKey, setExistingPosterKey] = useState<string | null>(null);
  const [autoPosterKey, setAutoPosterKey] = useState<string | null>(null);
  const [autoPosterPreviewUrl, setAutoPosterPreviewUrl] = useState<string | null>(null);
  const [generatingPoster, setGeneratingPoster] = useState(false);

  const [initialValues, setInitialValues] = useState<Record<string, unknown> | null>(isNew ? { name: '', description: '', equipment: '', categoryID: null, isPublished: false, videoFileKey: null, posterFileKey: null, tags: [] } : null);
  const isDirty = useFormDirtyTracking(initialValues, { name, description, equipment, categoryID, isPublished, videoFileKey, posterFileKey: posterFileKey || autoPosterKey, tags: sortTagsForCompare(tags) });

  useEffect(() => {
    setDirty(isDirty);
    return () => setDirty(false);
  }, [isDirty, setDirty]);

  useEffect(() => {
    listAllTags().then(setAvailableTags).catch(() => setAvailableTags([]));
  }, []);

  // Pre-select the default category (Performance) when creating new content.
  // Seed initialValues too so the default doesn't mark the pristine form dirty.
  useEffect(() => {
    if (!isNew) return;
    getDefaultCategoryId().then((defaultID) => {
      if (!defaultID) return;
      setCategoryID(defaultID);
      setInitialValues((v) => (v ? { ...v, categoryID: defaultID } : v));
    });
  }, [isNew]);

  useEffect(() => {
    if (!isNew && id) {
      getExercise(id).then((exercise) => {
        if (exercise) {
          const normalizedTags = normalizeTags(exercise.tags ?? []);
          setName(exercise.name);
          setDescription(exercise.description ?? '');
          setEquipment(exercise.equipment);
          setCategoryID(exercise.categoryID);
          setIsPublished(exercise.isPublished ?? false);
          setTags(normalizedTags);
          setInitialValues({ name: exercise.name, description: exercise.description ?? '', equipment: exercise.equipment, categoryID: exercise.categoryID, isPublished: exercise.isPublished ?? false, videoFileKey: null, posterFileKey: null, tags: sortTagsForCompare(normalizedTags) });
        }
        setLoading(false);
      });
      getExerciseVideoMedia(id).then((result) => {
        if (result) setExistingVideoKey(result.media.fileKey);
      });
      getExercisePosterMedia(id).then((result) => {
        if (result) setExistingPosterKey(result.media.fileKey);
      });
    }
  }, [id, isNew]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!categoryID) return;
    setSaving(true);
    try {
      let exerciseID = id!;
      const normalizedTags = normalizeTags(tags);
      if (isNew) {
        const created = await createExercise({ name, description, equipment, tags: normalizedTags, categoryID, isPublished });
        exerciseID = created.id;
      } else {
        await updateExercise({ id: exerciseID, name, description, equipment, tags: normalizedTags, categoryID, isPublished });
      }
      if (videoFileKey) await linkExerciseVideo(exerciseID, videoFileKey);
      const effectivePosterKey = posterFileKey || autoPosterKey;
      if (effectivePosterKey) await linkExercisePoster(exerciseID, effectivePosterKey);
      setDirty(false);
      navigate('/admin/exercises');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!id) return;
    await deleteExercise(id);
    navigate('/admin/exercises');
  }

  async function handleVideoUpload(key: string, file?: File) {
    setVideoFileKey(key);

    // Auto-generate poster if no manual poster exists
    if (file && !posterFileKey && !existingPosterKey) {
      setGeneratingPoster(true);
      try {
        const posterBlob = await extractVideoFrame(file);
        const posterFileName = file.name.replace(/\.[^.]+$/, '_poster.jpg');
        const posterKey = `exercise_poster/${posterFileName}`;
        // Show local preview immediately
        setAutoPosterPreviewUrl(URL.createObjectURL(posterBlob));
        uploadData({ path: posterKey, data: posterBlob });
        // Only set if user hasn't manually uploaded a poster during the async gap
        setAutoPosterKey(posterKey);
      } catch {
        // The browser cannot decode every format (e.g. HEVC .mov) — use the
        // poster the compression Lambda writes instead.
        const lambdaPoster = encodedPosterKey(key);
        if (lambdaPoster) setAutoPosterKey(lambdaPoster);
        else console.warn('Kunde inte auto-generera poster-bild');
      } finally {
        setGeneratingPoster(false);
      }
    }
  }

  if (loading) return <p className="text-stone-400">Laddar...</p>;

  return (
    <div className="max-w-lg">
      <h2 className="text-xl font-bold mb-4">{isNew ? 'Ny exercise' : 'Redigera exercise'}</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-2xl border border-stone-800 bg-gradient-to-r from-stone-900 to-stone-900/40 p-4">
          <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
            <div>
              <div className="text-[11px] uppercase tracking-wide text-stone-500 mb-1.5">Kategori <span className="text-[#F24E1E]">*</span></div>
              <CategorySelect value={categoryID} onChange={setCategoryID} />
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wide text-stone-500 mb-1.5">Publicering</div>
              <PublishToggle value={isPublished} onChange={setIsPublished} />
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="name" className="block text-sm text-stone-300 mb-1">Namn</label>
          <input id="name" type="text" value={name} onChange={(e) => setName(e.target.value)} required
            className="w-full px-4 py-2.5 bg-stone-800 text-white rounded-xl border border-stone-700 focus:border-[#F24E1E] focus:outline-none transition-colors" />
        </div>

        <div>
          <label htmlFor="equipment" className="block text-sm text-stone-300 mb-1">Utrustning</label>
          <input id="equipment" type="text" value={equipment} onChange={(e) => setEquipment(e.target.value)} required
            className="w-full px-4 py-2.5 bg-stone-800 text-white rounded-xl border border-stone-700 focus:border-[#F24E1E] focus:outline-none transition-colors" />
        </div>

        <div>
          <label htmlFor="description" className="block text-sm text-stone-300 mb-1">Beskrivning</label>
          <textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3}
            className="w-full px-4 py-2.5 bg-stone-800 text-white rounded-xl border border-stone-700 focus:border-[#F24E1E] focus:outline-none transition-colors" />
        </div>

        <div>
          <label className="block text-sm text-stone-300 mb-1">Taggar</label>
          <TagSelect
            value={tags}
            onChange={setTags}
            suggestions={availableTags}
            placeholder="Sök eller skapa tagg..."
          />
        </div>

        <div className="space-y-4">
          <MediaUpload
            label="Video (.mp4, .mov, .webm)"
            accept="video/mp4,video/quicktime,video/webm"
            fileKeyPrefix="exercise_video/"
            compressVideo
            onUpload={handleVideoUpload}
            onEncodeStatusChange={(status) => setVideoCompressing(status === 'compressing')}
            existingFileKey={!videoFileKey ? existingVideoKey : null}
          />

          <MediaUpload
            label="Poster-bild"
            accept="image/*"
            fileKeyPrefix="exercise_poster/"
            onUpload={(key) => setPosterFileKey(key)}
            existingFileKey={!posterFileKey ? (existingPosterKey ?? autoPosterKey) : null}
            initialPreviewUrl={autoPosterPreviewUrl}
          />
          {generatingPoster && (
            <p className="text-xs text-stone-400 mt-1">Genererar poster-bild från video...</p>
          )}
        </div>

        {videoCompressing && (
          <p className="text-xs text-amber-500">
            ⚠️ Videon komprimeras fortfarande. Du kan spara, men videon syns i appen först när den är klar.
          </p>
        )}

        <div className="flex gap-3">
          <button type="submit" disabled={saving || !categoryID}
            title={!categoryID ? 'Välj en kategori först' : undefined}
            className="px-4 py-2.5 bg-[#F24E1E] text-white text-sm font-medium rounded-xl hover:bg-[#d93d0f] disabled:opacity-50 transition-colors">
            {saving ? 'Sparar...' : 'Spara'}
          </button>
          <button type="button" onClick={() => guardedNavigate('/admin/exercises')}
            className="px-4 py-2.5 text-sm text-stone-300 hover:text-white rounded-xl transition-colors">
            Avbryt
          </button>
          {!isNew && (
            <button type="button" onClick={() => setShowDelete(true)}
              className="px-4 py-2.5 text-sm text-red-400 hover:text-red-300 ml-auto transition-colors">
              Ta bort
            </button>
          )}
        </div>
      </form>

      <ConfirmDialog
        open={showDelete}
        title="Ta bort exercise?"
        message={`Vill du verkligen ta bort "${name}"?`}
        onConfirm={handleDelete}
        onCancel={() => setShowDelete(false)}
      />
    </div>
  );
}
