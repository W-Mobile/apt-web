import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, Pencil, UserPlus } from 'lucide-react';
import { useNavigationGuard } from '../contexts/NavigationGuardContext';
import { ClubFormModal } from './ClubFormModal';
import { ClubPeopleTab, type PeopleFilter } from './ClubPeopleTab';
import { ActionNoticeBar } from './ActionNoticeBar';
import { useDraftChecks } from './useDraftChecks';
import { useMemberActions } from './useMemberActions';
import { DraftSender } from './DraftSender';
import { ClubImportSection, importOutcomeFromParams, importSummary, type ImportOutcome } from './ClubImportSection';
import { ClubTeamsTab } from './ClubTeamsTab';
import { AddPeopleDrawer } from './AddPeopleDrawer';
import { SegmentedControl, StatTile, primaryButton, secondaryButton } from './club-ui';
import { countLicenses, isActive, isOverLimit, licenseLabel } from './club-utils';
import { useClubData } from './useClubData';

export type ClubTab = 'teams' | 'people';

/** Club page with the tabs Lag · Personer (teams spec §3.2). */
export function ClubDetail() {
  const { id = '' } = useParams();
  const { navigate } = useNavigationGuard();
  const [searchParams, setSearchParams] = useSearchParams();
  const { club, members, teams, loading, error, reload } = useClubData(id);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<PeopleFilter>(() => ({
    role: 'all',
    team: 'all',
    status: (searchParams.get('status') as PeopleFilter['status'] | null) ?? 'all',
  }));
  const { checks, byMember, validating, error: checkError } = useDraftChecks(id, members, teams);
  const { busy, notice, setNotice, run } = useMemberActions(reload);

  // A team page passes the import result (counts and a code, never text) along.
  const passedImport = importOutcomeFromParams(searchParams);
  const passedKey = passedImport ? JSON.stringify(passedImport) : null;
  useEffect(() => {
    if (!passedKey) return;
    const outcome = JSON.parse(passedKey) as ImportOutcome;
    setNotice({ kind: outcome.error ? 'error' : 'info', text: importSummary(outcome) });
  }, [passedKey, setNotice]);

  // A team page reports players whose team pass was not delivered (a count only).
  const deliveryFailed = searchParams.get('deliveryFailed');
  useEffect(() => {
    if (!deliveryFailed || !/^\d{1,6}$/.test(deliveryFailed)) return;
    setNotice({
      kind: 'error',
      text: `Laget är borttaget, men ${deliveryFailed} spelare fick inte det nya lagets pass. Flytta dem till laget igen för att försöka på nytt.`,
    });
  }, [deliveryFailed, setNotice]);

  const tab: ClubTab = searchParams.get('tab') === 'people' ? 'people' : 'teams';

  function handleImported(outcome: ImportOutcome) {
    setAdding(false);
    setFilter({ role: 'all', team: 'all', status: 'DRAFT' });
    setTab('people');
    setNotice({ kind: outcome.error ? 'error' : 'info', text: importSummary(outcome) });
    void reload();
  }
  function setTab(next: ClubTab) {
    setSearchParams(next === 'teams' ? {} : { tab: next }, { replace: true });
  }

  if (loading) return <p className="text-stone-400">Laddar klubb...</p>;
  if (!club) return <p className="text-red-400">{error ?? 'Klubben finns inte.'}</p>;

  const used = countLicenses(members);
  const overLimit = isOverLimit(club, used);
  const coaches = members.filter((m) => m.role === 'COACH' && isActive(m));
  const people = members.filter((m) => m.status !== 'REMOVED');
  const activeMembers = members.filter(isActive).length;

  return (
    <div className="space-y-5 pb-24">
      <div className="flex items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => navigate('/admin/clubs')}
            className="inline-flex items-center gap-1 text-xs text-stone-400 hover:text-white"
          >
            <ChevronLeft className="w-3.5 h-3.5" />Klubbar
          </button>
          <h2 className="text-xl font-bold mt-1">{club.name}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setEditing(true)} className={`${secondaryButton} inline-flex items-center gap-2`}>
            <Pencil className="w-3.5 h-3.5" />Redigera klubb
          </button>
          <button type="button" onClick={() => setAdding(true)} className={`${primaryButton} inline-flex items-center gap-2`}>
            <UserPlus className="w-4 h-4" />Lägg till personer
          </button>
        </div>
      </div>

      <div data-testid="club-tiles" className="flex flex-wrap gap-3">
        <StatTile
          value={
            <span className="inline-flex items-center gap-2">
              {licenseLabel(club, used)}
              {overLimit && <AlertTriangle className="w-5 h-5" />}
            </span>
          }
          label={overLimit ? 'Spelare · över gräns' : 'Spelare'}
          warning={overLimit}
        />
        <StatTile value={teams.length} label="Lag" />
        <StatTile value={coaches.length} label="Tränare" />
        <StatTile value={club.endDate} label="Slutdatum" />
      </div>

      {(error || checkError) && <p className="text-sm text-red-400">{error ?? checkError}</p>}
      <ActionNoticeBar notice={notice} onClose={() => setNotice(null)} />

      <SegmentedControl<ClubTab>
        ariaLabel="Flikar"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'teams', label: <>Lag<span className="text-stone-500 ml-1">{teams.length}</span></> },
          { value: 'people', label: <>Personer<span className="text-stone-500 ml-1">{people.length}</span></> },
        ]}
      />

      {tab === 'teams' && (
        <ClubTeamsTab
          clubId={club.id}
          members={members}
          teams={teams}
          onChanged={reload}
          onOpenTeam={(teamId) => navigate(`/admin/clubs/${club.id}/teams/${teamId}`)}
        />
      )}
      {tab === 'people' && (
        <ClubPeopleTab
          club={club}
          members={members}
          teams={teams}
          checks={byMember}
          filter={filter}
          onFilterChange={setFilter}
          selected={selected}
          onSelectedChange={setSelected}
          run={run}
          busy={busy}
          onChanged={reload}
        />
      )}

      <DraftSender
        club={club}
        members={members}
        teams={teams}
        checks={checks}
        byMember={byMember}
        validating={validating}
        selected={selected}
        onSent={() => setSelected(new Set())}
        onShowErrors={() => {
          setFilter({ role: 'all', team: 'all', status: 'NEEDS_ACTION' });
          setTab('people');
        }}
        onChanged={reload}
        onNotice={setNotice}
      />

      {adding && (
        <AddPeopleDrawer
          clubId={club.id}
          clubName={club.name}
          teams={teams}
          onClose={() => setAdding(false)}
          onChanged={reload}
          importSection={({ role, teamIds }) => (
            <ClubImportSection clubId={club.id} clubName={club.name} teams={teams} role={role} teamIds={teamIds} onImported={handleImported} />
          )}
        />
      )}

      {editing && (
        <ClubFormModal
          club={club}
          licensesUsed={used}
          activeMembers={activeMembers}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            void reload();
          }}
        />
      )}
    </div>
  );
}
