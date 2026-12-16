import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import type { ClubMember, Team } from './club-api';
import { Modal, primaryButton } from './club-ui';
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
