import { ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useNavigationGuard } from '../contexts/NavigationGuardContext';
import { ClubMember, ClubRole, Team, createDraft, createTeam } from './club-api';
import { SegmentedControl, StatusPill, inputClass, secondaryButton } from './club-ui';
import { fullName, isValidEmail, resultMessage } from './club-utils';
import { teamNameError } from './team-utils';
import { useEscapeClose } from './useEscapeClose';

export interface AddPeopleDrawerProps {
  clubId: string;
  clubName: string;
  teams: Team[];
  initialRole?: ClubRole;
  initialTeamIds?: string[];
  onClose: () => void;
  /** Reloads the club (after a draft or a team is created). */
  onChanged: () => Promise<void>;
  /** The import section (step 6) is rendered here. */
  importSection?: (ctx: { role: ClubRole; teamIds: string[] }) => ReactNode;
}

/**
 * "Lägg till personer" (teams spec §3.6, design views 4 and 14). Opens over the
 * current page and never changes tab or page. Every row is saved as Utkast at
 * once; role and team stay for the next person.
 */
export function AddPeopleDrawer({
  clubId,
  teams,
  initialRole = 'PLAYER',
  initialTeamIds = [],
  onClose,
  onChanged,
  importSection,
}: AddPeopleDrawerProps) {
  const [role, setRole] = useState<ClubRole>(initialRole);
  const [playerTeam, setPlayerTeam] = useState(initialTeamIds[0] ?? '');
  const [coachTeams, setCoachTeams] = useState<string[]>(initialTeamIds);
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // A ref, not only state: a second Enter can arrive before the re-render.
  const addingRef = useRef(false);
  const [added, setAdded] = useState<ClubMember[]>([]);

  const [newTeamOpen, setNewTeamOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamError, setNewTeamError] = useState<string | null>(null);
  const [creatingTeam, setCreatingTeam] = useState(false);

  // Typed-but-not-added text is the only thing that can be lost.
  const { setDirty } = useNavigationGuard();
  const formDirty = !!(email.trim() || firstName.trim() || lastName.trim());
  useEffect(() => {
    setDirty(formDirty);
    return () => setDirty(false);
  }, [formDirty, setDirty]);

  const teamIds = role === 'PLAYER' ? (playerTeam ? [playerTeam] : []) : coachTeams;
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? '';

  async function handleAdd() {
    if (addingRef.current) return;
    setFormError(null);
    if (!email.trim() || !firstName.trim() || !lastName.trim()) {
      setFormError('Fyll i e-post, förnamn och efternamn.');
      return;
    }
    if (!isValidEmail(email)) {
      setFormError('Ogiltig e-postadress.');
      return;
    }
    if (role === 'PLAYER' && !playerTeam) {
      setFormError('Välj lag.');
      return;
    }
    addingRef.current = true;
    setAdding(true);
    try {
      const draft = await createDraft({ clubID: clubId, email, firstName, lastName, role, teamIDs: teamIds });
      setEmail('');
      setFirstName('');
      setLastName('');
      setAdded((prev) => [...prev, draft]);
      await onChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Kunde inte lägga till raden.');
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  }

  const localTeamError = newTeamName.trim() ? teamNameError(newTeamName, teams) : null;

  async function handleCreateTeam() {
    if (localTeamError || !newTeamName.trim()) return;
    setCreatingTeam(true);
    setNewTeamError(null);
    try {
      const team = await createTeam(clubId, newTeamName);
      if (role === 'PLAYER') setPlayerTeam(team.teamID);
      else setCoachTeams((prev) => [...prev, team.teamID]);
      setNewTeamName('');
      setNewTeamOpen(false);
      await onChanged();
    } catch (err) {
      setNewTeamError(resultMessage(err instanceof Error ? err.message : 'Okänt fel'));
    } finally {
      setCreatingTeam(false);
    }
  }

  function toggleCoachTeam(id: string) {
    setCoachTeams((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  }

  const onEnter = (e: React.KeyboardEvent) => e.key === 'Enter' && void handleAdd();
  useEscapeClose(onClose);

  // On the body: inside page content (e.g. space-y-*) the overlay got a top margin.
  return createPortal(
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lägg till personer"
        className="h-full w-full max-w-md overflow-y-auto border-l border-stone-700 bg-stone-900 p-6 space-y-5"
      >
        <div className="flex items-start justify-between">
          <h2 className="text-lg font-semibold text-white">Lägg till personer</h2>
          <button type="button" onClick={onClose} aria-label="Stäng" className="text-stone-500 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <span className="block text-sm text-stone-300 mb-1">Roll</span>
          <SegmentedControl<ClubRole>
            ariaLabel="Roll"
            value={role}
            onChange={(r) => {
              setRole(r);
              setFormError(null);
            }}
            options={[
              { value: 'PLAYER', label: 'Spelare' },
              { value: 'COACH', label: 'Tränare' },
            ]}
          />
        </div>

        <div className="space-y-2">
          {role === 'PLAYER' ? (
            <>
              <label htmlFor="drawer-team" className="block text-sm text-stone-300">Lag</label>
              <select id="drawer-team" value={playerTeam} onChange={(e) => setPlayerTeam(e.target.value)} className={inputClass}>
                <option value="">Välj lag</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <p className="text-xs text-stone-500">Tränare kan ha flera lag – då blir detta ett flerval.</p>
            </>
          ) : (
            <fieldset>
              <legend className="block text-sm text-stone-300 mb-1">
                Lag <span className="text-stone-500">(valfritt, flera går)</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {teams.map((t) => (
                  <label
                    key={t.id}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs cursor-pointer ${
                      coachTeams.includes(t.id) ? 'border-[#F24E1E] bg-[#F24E1E]/10 text-white' : 'border-stone-700 text-stone-300'
                    }`}
                  >
                    <input type="checkbox" checked={coachTeams.includes(t.id)} onChange={() => toggleCoachTeam(t.id)} className="sr-only" aria-label={t.name} />
                    {t.name}
                  </label>
                ))}
              </div>
              <p className="text-xs text-stone-500 mt-2">En tränare utan lag kan bjudas in, men ser inga spelare förrän hen läggs till i ett lag.</p>
            </fieldset>
          )}

          {newTeamOpen ? (
            <div className="space-y-1">
              <div className="flex gap-2">
                <input
                  aria-label="Nytt lagnamn"
                  autoFocus
                  value={newTeamName}
                  placeholder="Dam A"
                  onChange={(e) => {
                    setNewTeamName(e.target.value);
                    setNewTeamError(null);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && void handleCreateTeam()}
                  className={inputClass}
                />
                <button
                  type="button"
                  disabled={!newTeamName.trim() || !!localTeamError || creatingTeam}
                  onClick={() => void handleCreateTeam()}
                  className={secondaryButton}
                >
                  Skapa
                </button>
              </div>
              {(localTeamError || newTeamError) && <p className="text-xs text-red-400">{localTeamError ?? newTeamError}</p>}
            </div>
          ) : (
            <button type="button" onClick={() => setNewTeamOpen(true)} className="text-xs text-[#F24E1E] hover:text-[#ff6a3d]">
              + Nytt lag
            </button>
          )}
        </div>

        <div className="space-y-3 border-t border-stone-800 pt-4">
          <div>
            <label htmlFor="drawer-email" className="block text-sm text-stone-300 mb-1">E-post</label>
            <input id="drawer-email" type="email" placeholder="namn@exempel.se" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={onEnter} className={inputClass} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="drawer-first" className="block text-sm text-stone-300 mb-1">Förnamn</label>
              <input id="drawer-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} onKeyDown={onEnter} className={inputClass} />
            </div>
            <div>
              <label htmlFor="drawer-last" className="block text-sm text-stone-300 mb-1">Efternamn</label>
              <input id="drawer-last" value={lastName} onChange={(e) => setLastName(e.target.value)} onKeyDown={onEnter} className={inputClass} />
            </div>
          </div>
          {formError && <p className="text-xs text-red-400">{formError}</p>}
          <button type="button" onClick={() => void handleAdd()} disabled={adding} className={`${secondaryButton} w-full`}>
            {adding ? 'Lägger till…' : 'Lägg till'}
          </button>
        </div>

        {added.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-wider text-stone-500">Tillagda nu · {added.length}</p>
            <ul aria-label="Tillagda nu" className="space-y-1.5">
              {added.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 rounded-xl border border-stone-800 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-sm text-white">{fullName(m)}</span>
                    <span className="block text-xs text-stone-500 truncate">
                      {[m.email, ...(m.teamIDs ?? []).map(teamName).filter(Boolean)].join(' · ')}
                    </span>
                  </span>
                  <StatusPill status="DRAFT" />
                </li>
              ))}
            </ul>
          </div>
        )}

        {importSection?.({ role, teamIds })}

        <p className="text-xs text-stone-500 border-t border-stone-800 pt-3">Inget skickas förrän du trycker på Skicka inbjudningar.</p>
      </div>
    </div>,
    document.body,
  );
}
