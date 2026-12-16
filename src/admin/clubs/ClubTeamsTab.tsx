import { useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { ClubMember, Team, createTeam } from './club-api';
import { MemberAvatar, primaryButton } from './club-ui';
import { fullName } from './club-utils';
import { teamStats } from './team-utils';
import { TeamNameModal } from './TeamNameModal';

const MAX_COACHES_ON_CARD = 3;

interface ClubTeamsTabProps {
  clubId: string;
  members: ClubMember[];
  teams: Team[];
  onChanged: () => Promise<void>;
  onOpenTeam: (teamId: string) => void;
}

/** Tab Lag: a grid of team cards and "+ Nytt lag" (teams spec §3.3, design views 1 and 15). */
export function ClubTeamsTab({ clubId, members, teams, onChanged, onOpenTeam }: ClubTeamsTabProps) {
  const [creating, setCreating] = useState(false);

  async function handleCreate(name: string) {
    await createTeam(clubId, name);
    setCreating(false);
    await onChanged();
  }

  return (
    <div className="space-y-4">
      {teams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-700 px-4 py-12 text-center space-y-3">
          <p className="text-base font-semibold text-white">Inga lag ännu</p>
          <p className="text-sm text-stone-400 max-w-md mx-auto">
            Skapa klubbens första lag för att kunna lägga till spelare. Tränare kan bjudas in före lagen finns.
          </p>
          <button type="button" onClick={() => setCreating(true)} className={`${primaryButton} inline-flex items-center gap-2`}>
            <Plus className="w-4 h-4" />Nytt lag
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {teams.map((team) => (
            <TeamCard key={team.id} team={team} members={members} onOpen={() => onOpenTeam(team.id)} />
          ))}
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="rounded-2xl border border-dashed border-stone-700 hover:border-[#F24E1E] hover:bg-[#F24E1E]/[0.03] transition-colors p-5 flex flex-col items-center justify-center gap-2 text-stone-300 hover:text-[#F24E1E] min-h-[160px]"
          >
            <Plus className="w-6 h-6" />
            <span className="text-sm font-medium">Nytt lag</span>
          </button>
        </div>
      )}

      {creating && <TeamNameModal teams={teams} onCancel={() => setCreating(false)} onSave={handleCreate} />}
    </div>
  );
}

function TeamCard({ team, members, onOpen }: { team: Team; members: ClubMember[]; onOpen: () => void }) {
  const stats = teamStats(team.id, members);
  const shown = stats.coaches.slice(0, MAX_COACHES_ON_CARD);
  const more = stats.coaches.length - shown.length;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="rounded-2xl border border-stone-800 bg-stone-900 p-5 text-left hover:border-stone-600 transition-colors space-y-3"
    >
      <div className="text-lg font-semibold text-white">{team.name}</div>
      <div>
        <div className="text-xs uppercase tracking-wider text-stone-500 mb-1.5">Tränare</div>
        {stats.missingCoach ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/20 bg-red-500/10 px-2.5 py-0.5 text-xs font-medium text-red-300">
            <AlertTriangle className="w-3.5 h-3.5" />Saknar tränare
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {shown.map((c) => (
              <span key={c.id} data-testid="team-coach" className="inline-flex items-center gap-1.5 text-sm text-stone-200">
                <MemberAvatar member={c} size="sm" />
                {fullName(c)}
              </span>
            ))}
            {more > 0 && <span className="text-xs text-stone-400">+{more}</span>}
          </div>
        )}
      </div>
      <div className="text-sm text-stone-400">
        {stats.playerCount} spelare{stats.draftCount > 0 && ` · ${stats.draftCount} utkast`}
      </div>
    </button>
  );
}
