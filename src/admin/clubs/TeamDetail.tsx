import { useState } from 'react';
import { SearchInput } from '../components/SearchInput';
import { useParams } from 'react-router-dom';
import { ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { useNavigationGuard } from '../contexts/NavigationGuardContext';
import { addTeamCoaches, deleteTeam, movePlayers, removeTeamCoach, renameTeam, setCoachTeams } from './club-api';
import { ActionNoticeBar } from './ActionNoticeBar';
import { MemberAvatar, RowMenu, StatusPill, secondaryButton } from './club-ui';
import { fullName, isActive, resultMessage } from './club-utils';
import { isInTeam, playersOfTeam, teamIdsOf, teamStats } from './team-utils';
import { PeopleTable } from './PeopleTable';
import { AddCoachesModal, DeleteTeamModal, teamNames } from './TeamModals';
import { TeamNameModal } from './TeamNameModal';
import { AddPeopleDrawer } from './AddPeopleDrawer';
import type { ClubRole } from './club-api';
import { useClubData } from './useClubData';
import { useMemberActions } from './useMemberActions';
import { useDraftChecks } from './useDraftChecks';
import { DraftSender } from './DraftSender';
import { ClubImportSection, importOutcomeParams } from './ClubImportSection';

/** Team page: coaches and players of one team (teams spec §3.4, design view 2). */
export function TeamDetail() {
  const { id = '', teamId = '' } = useParams();
  const { navigate } = useNavigationGuard();
  const { club, members, teams, loading, error, reload } = useClubData(id);
  const { busy, notice, setNotice, run } = useMemberActions(reload);
  const { checks, byMember, validating } = useDraftChecks(id, members, teams);
  const [addingCoaches, setAddingCoaches] = useState(false);
  const [search, setSearch] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [drawerRole, setDrawerRole] = useState<ClubRole | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  if (loading) return <p className="text-stone-400">Laddar lag...</p>;
  if (!club) return <p className="text-red-400">{error ?? 'Klubben finns inte.'}</p>;
  const team = teams.find((t) => t.id === teamId);
  if (!team) return <p className="text-red-400">Laget finns inte.</p>;

  const stats = teamStats(team.id, members);
  const coachCandidates = members
    .filter((m) => m.role === 'COACH' && isActive(m) && !isInTeam(m, team.id))
    .sort((a, b) => fullName(a).localeCompare(fullName(b), 'sv'));
  // Coach drafts on the team (e.g. from Bjud in ny tränare) are shown and sent here too.
  const draftCoaches = members
    .filter((m) => m.role === 'COACH' && m.status === 'DRAFT' && isInTeam(m, team.id))
    .sort((a, b) => fullName(a).localeCompare(fullName(b), 'sv'));
  const coachRows = [...stats.coaches, ...draftCoaches];
  const q = search.trim().toLowerCase();
  const players = playersOfTeam(team.id, members)
    .filter((p) => !q || fullName(p).toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
    .sort((a, b) => fullName(a).localeCompare(fullName(b), 'sv'));

  return (
    <div className="space-y-6 pb-24">
      <div>
        <nav aria-label="Brödsmulor" className="flex items-center gap-1 text-xs text-stone-400">
          <button type="button" onClick={() => navigate('/admin/clubs')} className="hover:text-white">Klubbar</button>
          <ChevronRight className="w-3 h-3" />
          <button type="button" onClick={() => navigate(`/admin/clubs/${club.id}`)} className="hover:text-white">{club.name}</button>
          <ChevronRight className="w-3 h-3" />
          <span className="text-stone-300">{team.name}</span>
        </nav>
        <div className="flex items-center justify-between gap-4 mt-1">
          <h2 className="text-xl font-bold">{team.name}</h2>
          <RowMenu
            label="Lagmeny"
            items={[
              { label: 'Byt namn', icon: <Pencil className="w-4 h-4" />, onSelect: () => setRenaming(true) },
              { label: 'Ta bort lag', icon: <Trash2 className="w-4 h-4" />, danger: true, onSelect: () => setDeleting(true) },
            ]}
          />
        </div>
        <p className="text-sm text-stone-400 mt-0.5">
          {stats.playerCount} spelare · {stats.coaches.length} tränare
        </p>
      </div>

      <ActionNoticeBar notice={notice} onClose={() => setNotice(null)} />

      <section aria-labelledby="team-coaches" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 id="team-coaches" className="text-base font-semibold text-white">Tränare</h3>
          <button type="button" onClick={() => setAddingCoaches(true)} className={`${secondaryButton} inline-flex items-center gap-2`}>
            <Plus className="w-4 h-4" />Lägg till tränare
          </button>
        </div>
        {stats.coaches.length === 0 && (
          <p className="rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
            Saknar tränare – spelarna syns inte för någon tränare förrän du lägger till en.
          </p>
        )}
        {coachRows.length > 0 && (
          <ul className="rounded-2xl border border-stone-800 divide-y divide-stone-800">
            {coachRows.map((coach) => {
              const others = teamNames(coach, teams, team.id);
              return (
                <li key={coach.id} className="flex items-center gap-3 px-4 py-3">
                  <MemberAvatar member={coach} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-white">{fullName(coach)}</div>
                    <div className="text-xs text-stone-500">{coach.email}</div>
                  </div>
                  <StatusPill status={coach.status} />
                  <span className="text-xs text-stone-400 w-32">{others.length ? `Även ${others.join(', ')}` : `Bara ${team.name}`}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          coach.status === 'DRAFT'
                            ? setCoachTeams(coach.id, teamIdsOf(coach).filter((t) => t !== team.id))
                            : removeTeamCoach(team.id, coach.id),
                        `${fullName(coach)} är borttagen från ${team.name}.`,
                      )
                    }
                    className="text-xs text-red-400/80 hover:text-red-400"
                  >
                    Ta bort från laget
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-stone-500">Tränarna ser alla spelare i laget. Tas en tränare bort stannar spelarna kvar i laget.</p>
      </section>

      <section aria-labelledby="team-players" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="team-players" className="text-base font-semibold text-white">Spelare</h3>
          <div className="flex items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Sök spelare..." />
            <button type="button" onClick={() => setDrawerRole('PLAYER')} className={`${secondaryButton} inline-flex items-center gap-2 whitespace-nowrap`}>
              <Plus className="w-4 h-4" />Lägg till spelare
            </button>
          </div>
        </div>
        <PeopleTable
          club={club}
          rows={players}
          members={members}
          teams={teams}
          currentTeam={team}
          checks={byMember}
          selected={selected}
          onSelectedChange={setSelected}
          run={run}
          busy={busy}
          onChanged={reload}
        />
      </section>

      <DraftSender
        club={club}
        members={members}
        teams={teams}
        checks={checks}
        byMember={byMember}
        validating={validating}
        selected={selected}
        scopeIds={new Set([...playersOfTeam(team.id, members), ...draftCoaches].map((p) => p.id))}
        onSent={() => setSelected(new Set())}
        onShowErrors={() => navigate(`/admin/clubs/${club.id}?tab=people&status=NEEDS_ACTION`)}
        onChanged={reload}
        onNotice={setNotice}
      />

      {drawerRole && (
        <AddPeopleDrawer
          clubId={club.id}
          clubName={club.name}
          teams={teams}
          initialRole={drawerRole}
          initialTeamIds={[team.id]}
          onClose={() => setDrawerRole(null)}
          onChanged={reload}
          importSection={({ role, teamIds }) => (
            <ClubImportSection
              clubId={club.id}
              clubName={club.name}
              teams={teams}
              role={role}
              teamIds={teamIds}
              onImported={(outcome) =>
                navigate(`/admin/clubs/${club.id}?tab=people&status=DRAFT&${importOutcomeParams(outcome)}`)
              }
            />
          )}
        />
      )}

      {renaming && (
        <TeamNameModal
          teams={teams}
          team={team}
          onCancel={() => setRenaming(false)}
          onSave={async (name) => {
            await renameTeam(team.id, name);
            setRenaming(false);
            setNotice({ kind: 'info', text: `Laget heter nu ${name}.` });
            await reload();
          }}
        />
      )}

      {deleting && (
        <DeleteTeamModal
          team={team}
          teams={teams}
          playerCount={playersOfTeam(team.id, members).filter((p) => p.status !== 'DRAFT').length}
          draftCount={stats.draftCount}
          onCancel={() => setDeleting(false)}
          onConfirm={async (target) => {
            setDeleting(false);
            try {
              const res = await deleteTeam(team.id, target);
              // DELIVERY_FAILED: the team is gone and the players are moved, but
              // the new team's passes were not delivered. A repeat move repairs it.
              let stillFailed = 0;
              if (res.status === 'partial' && target && res.failedMemberIDs?.length) {
                try {
                  const retry = await movePlayers(res.failedMemberIDs, target);
                  stillFailed = (retry.results ?? []).filter((r) => r.status === 'error').length;
                } catch {
                  stillFailed = res.failedMemberIDs.length;
                }
              }
              navigate(`/admin/clubs/${club.id}${stillFailed ? `?deliveryFailed=${stillFailed}` : ''}`);
            } catch (err) {
              setNotice({ kind: 'error', text: resultMessage(err instanceof Error ? err.message : 'Okänt fel') });
            }
          }}
        />
      )}

      {addingCoaches && (
        <AddCoachesModal
          team={team}
          teams={teams}
          candidates={coachCandidates}
          onCancel={() => setAddingCoaches(false)}
          onInviteNew={() => {
            setAddingCoaches(false);
            setDrawerRole('COACH');
          }}
          onConfirm={(ids) => {
            setAddingCoaches(false);
            void run(() => addTeamCoaches(team.id, ids), ids.length === 1 ? 'Tränaren är tillagd i laget.' : `${ids.length} tränare är tillagda i laget.`);
          }}
        />
      )}
    </div>
  );
}
