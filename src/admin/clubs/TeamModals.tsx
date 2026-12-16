import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import type { ClubMember, Team } from './club-api';
import { Modal, inputClass, primaryButton } from './club-ui';
import { fullName } from './club-utils';
import { teamIdsOf } from './team-utils';
import { cancelButton } from './TeamNameModal';

const STATUS_LABEL: Record<string, string> = { DRAFT: 'Utkast', INVITED: 'Inbjuden', JOINED: 'Ansluten', DECLINED: 'Tackat nej' };

/** "U16, U18" or "Inget lag" for a person's teams. */
export function teamNames(member: Pick<ClubMember, 'teamIDs'>, teams: Team[], exceptId?: string): string[] {
  const byId = new Map(teams.map((t) => [t.id, t.name]));
  return teamIdsOf(member)
    .filter((id) => id !== exceptId)
    .map((id) => byId.get(id))
    .filter((name): name is string => !!name);
}

function toggled(set: Set<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** "Lägg till tränare i U18": club coaches not yet on the team (design view 9). */
export function AddCoachesModal({
  team,
  candidates,
  teams,
  onCancel,
  onConfirm,
  onInviteNew,
}: {
  team: Team;
  candidates: ClubMember[];
  teams: Team[];
  onCancel: () => void;
  onConfirm: (coachIds: string[]) => void;
  onInviteNew?: () => void;
}) {
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  return (
    <Modal
      title={`Lägg till tränare i ${team.name}`}
      onClose={onCancel}
      footer={
        <>
          <button type="button" onClick={onCancel} className={cancelButton}>Avbryt</button>
          <button type="button" disabled={chosen.size === 0} onClick={() => onConfirm([...chosen])} className={primaryButton}>
            Lägg till {chosen.size} tränare
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-stone-400">Klubbens tränare som inte är med i {team.name}.</p>
        {candidates.length === 0 ? (
          <p className="text-sm text-stone-500">Alla klubbens tränare är redan med i laget.</p>
        ) : (
          <ul className="space-y-1.5">
            {candidates.map((c) => {
              const others = teamNames(c, teams);
              return (
                <li key={c.id}>
                  <label className="flex items-center gap-3 rounded-xl border border-stone-700 px-3 py-2 cursor-pointer hover:bg-stone-800/60">
                    <input
                      type="checkbox"
                      checked={chosen.has(c.id)}
                      onChange={() => setChosen((s) => toggled(s, c.id))}
                      className="w-4 h-4 accent-[#F24E1E]"
                      aria-label={fullName(c)}
                    />
                    <span className="flex-1">
                      <span className="block text-sm text-white">{fullName(c)}</span>
                      <span className="block text-xs text-stone-400">
                        {STATUS_LABEL[c.status ?? 'DRAFT']} · {others.length ? others.join(', ') : 'Inget lag'}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {onInviteNew && (
          <button type="button" onClick={onInviteNew} className="inline-flex items-center gap-1.5 text-sm text-[#F24E1E] hover:text-[#ff6a3d]">
            <UserPlus className="w-4 h-4" />Bjud in ny tränare
          </button>
        )}
      </div>
    </Modal>
  );
}

/** "Elias Nordström och Omar Haddad" (max three names, then a count). */
export function joinNames(people: ClubMember[]): string {
  const names = people.map(fullName);
  if (names.length > 3) return `${names.length} spelare`;
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} och ${names[names.length - 1]}`;
}

/** "Flytta spelare till lag" (design view 11). */
export function MovePlayersModal({
  players,
  teams,
  fromTeam,
  onCancel,
  onConfirm,
}: {
  players: ClubMember[];
  teams: Team[];
  /** The team they all move from, when known (team page). */
  fromTeam?: Team | null;
  onCancel: () => void;
  onConfirm: (targetTeamId: string) => void;
}) {
  const [target, setTarget] = useState('');
  const targetTeam = teams.find((t) => t.id === target);
  const options = teams.filter((t) => t.id !== fromTeam?.id);
  const from = fromTeam ? `${fromTeam.name}:s tränare` : 'Det gamla lagets tränare';
  return (
    <Modal
      title={`Flytta ${players.length} spelare`}
      onClose={onCancel}
      footer={
        <>
          <button type="button" onClick={onCancel} className={cancelButton}>Avbryt</button>
          <button type="button" disabled={!target} onClick={() => onConfirm(target)} className={primaryButton}>Flytta</button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-stone-400">
          {joinNames(players)} flyttas{fromTeam ? ` från ${fromTeam.name}` : ''}.
        </p>
        <div>
          <label htmlFor="move-team" className="block text-sm text-stone-300 mb-1">Till lag</label>
          <select id="move-team" value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass}>
            <option value="">Välj lag</option>
            {options.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        {targetTeam && (
          <p className="text-xs text-stone-400">
            {from} slutar se dem. {targetTeam.name}:s tränare ser dem direkt, med statistik från när de gick med i klubben. Pass de
            redan fått finns kvar.
          </p>
        )}
      </div>
    </Modal>
  );
}

/** A confirmation built on Modal (so it is a labelled dialog). */
export function ConfirmModal({
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
  danger = true,
}: {
  title: string;
  message?: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  danger?: boolean;
}) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button type="button" onClick={onCancel} className={cancelButton}>Avbryt</button>
          <button
            type="button"
            onClick={onConfirm}
            className={danger ? 'px-4 py-2 text-sm bg-red-600 text-white rounded-xl hover:bg-red-700 transition-colors' : primaryButton}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      {message && <p className="text-sm text-stone-400">{message}</p>}
    </Modal>
  );
}

/**
 * "Ta bort lag" (design view 12). A team with players (or player drafts) needs
 * a target team; an empty team is deleted after a plain confirmation.
 */
export function DeleteTeamModal({
  team,
  teams,
  playerCount,
  draftCount,
  onCancel,
  onConfirm,
}: {
  team: Team;
  teams: Team[];
  playerCount: number;
  draftCount: number;
  onCancel: () => void;
  onConfirm: (targetTeamId: string | null) => void;
}) {
  const [target, setTarget] = useState('');
  const needsTarget = playerCount + draftCount > 0;
  const others = teams.filter((t) => t.id !== team.id);
  return (
    <Modal
      title={`Ta bort ${team.name}?`}
      onClose={onCancel}
      footer={
        <>
          <button type="button" onClick={onCancel} className={cancelButton}>Avbryt</button>
          <button
            type="button"
            disabled={needsTarget && !target}
            onClick={() => onConfirm(needsTarget ? target : null)}
            className="px-4 py-2 text-sm bg-red-600 text-white rounded-xl hover:bg-red-700 disabled:opacity-50 transition-colors"
          >
            {needsTarget ? 'Flytta och ta bort lag' : 'Ta bort lag'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {needsTarget ? (
          <>
            <p className="text-sm text-stone-400">
              {team.name} har {playerCount} spelare{draftCount > 0 && ` och ${draftCount} utkast`}. Flytta dem till ett annat lag innan
              laget tas bort.
            </p>
            {others.length ? (
              <div>
                <label htmlFor="delete-target" className="block text-sm text-stone-300 mb-1">Flytta spelarna till</label>
                <select id="delete-target" value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass}>
                  <option value="">Välj lag</option>
                  {others.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-sm text-amber-300">Skapa ett annat lag först, så att spelarna har någonstans att ta vägen.</p>
            )}
          </>
        ) : (
          <p className="text-sm text-stone-400">Laget har inga spelare.</p>
        )}
        <p className="text-xs text-stone-500">Tränarna stannar i klubben. Ett lag utan spelare tas bort direkt efter en bekräftelse.</p>
      </div>
    </Modal>
  );
}
