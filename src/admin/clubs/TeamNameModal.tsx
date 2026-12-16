import { useState } from 'react';
import type { Team } from './club-api';
import { Modal, inputClass, primaryButton } from './club-ui';
import { resultMessage } from './club-utils';
import { TEAM_NAME_MAX, teamNameError } from './team-utils';

export const cancelButton = 'px-4 py-2 text-sm text-stone-300 hover:text-white rounded-xl border border-stone-700';

/**
 * "Nytt lag" (design view 7) and "Byt namn". One field, Lagnamn, checked
 * locally for duplicates (any letter case); the backend checks again.
 */
export function TeamNameModal({
  teams,
  team,
  onCancel,
  onSave,
}: {
  teams: Pick<Team, 'id' | 'name'>[];
  /** The team to rename; omit to create a new team. */
  team?: Pick<Team, 'id' | 'name'>;
  onCancel: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(team?.name ?? '');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const localError = teamNameError(name, teams, team?.id);
  const unchanged = !!team && name.trim() === team.name;
  // An empty field isn't an error until something has been typed.
  const shownError = serverError ?? (touched && name.trim() ? localError : null);

  async function save() {
    if (localError || unchanged) return;
    setSaving(true);
    setServerError(null);
    try {
      await onSave(name.trim());
    } catch (err) {
      setServerError(resultMessage(err instanceof Error ? err.message : 'Okänt fel'));
    } finally {
      setSaving(false);
    }
  }

  const title = team ? 'Byt namn' : 'Nytt lag';
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button type="button" onClick={onCancel} className={cancelButton}>Avbryt</button>
          <button type="button" disabled={!!localError || unchanged || saving} onClick={() => void save()} className={primaryButton}>
            {team ? 'Spara' : 'Skapa lag'}
          </button>
        </>
      }
    >
      <div className="space-y-2">
        <label htmlFor="team-name" className="block text-sm text-stone-300">Lagnamn</label>
        <input
          id="team-name"
          autoFocus
          maxLength={TEAM_NAME_MAX + 10}
          value={name}
          placeholder="U18"
          onChange={(e) => {
            setName(e.target.value);
            setTouched(true);
            setServerError(null);
          }}
          onKeyDown={(e) => e.key === 'Enter' && void save()}
          className={`${inputClass} ${shownError ? 'border-red-500/60' : ''}`}
        />
        {shownError ? (
          <p className="text-xs text-red-400">{shownError}</p>
        ) : (
          <p className="text-xs text-stone-500">Exempel: Herr A, U16, Dam A. Namnet måste vara unikt i klubben.</p>
        )}
      </div>
    </Modal>
  );
}
