import { useMemo, useState } from 'react';
import { SearchInput } from '../components/SearchInput';
import type { Club, ClubMember, DraftCheck, MemberStatus, Team } from './club-api';
import { FilterPills } from './club-ui';
import { fullName, hasErrors } from './club-utils';
import { PeopleTable, type RunAction } from './PeopleTable';
import { teamIdsOf } from './team-utils';

export const NO_TEAM = '__none__';

export interface PeopleFilter {
  role: 'all' | 'COACH' | 'PLAYER';
  /** 'all', a team id, or NO_TEAM. */
  team: string;
  /** 'all' hides removed people; NEEDS_ACTION = drafts with errors. */
  status: 'all' | MemberStatus | 'NEEDS_ACTION';
}

interface ClubPeopleTabProps {
  club: Club;
  members: ClubMember[];
  teams: Team[];
  checks: Map<string, DraftCheck[]>;
  filter: PeopleFilter;
  onFilterChange: (filter: PeopleFilter) => void;
  selected: Set<string>;
  onSelectedChange: (selected: Set<string>) => void;
  run: RunAction;
  busy: boolean;
  onChanged: () => Promise<void>;
}

const STATUS_OPTIONS: { value: MemberStatus; label: string }[] = [
  { value: 'DRAFT', label: 'Utkast' },
  { value: 'INVITED', label: 'Inbjuden' },
  { value: 'JOINED', label: 'Ansluten' },
  { value: 'DECLINED', label: 'Tackat nej' },
];

export function filterPeople(members: ClubMember[], filter: PeopleFilter, checks: Map<string, DraftCheck[]>, search: string): ClubMember[] {
  const q = search.trim().toLowerCase();
  return members
    .filter((m) => {
      if (filter.status === 'all') return m.status !== 'REMOVED';
      if (filter.status === 'NEEDS_ACTION') return m.status === 'DRAFT' && hasErrors(checks.get(m.id));
      return m.status === filter.status;
    })
    .filter((m) => filter.role === 'all' || m.role === filter.role)
    .filter((m) => {
      if (filter.team === 'all') return true;
      const ids = teamIdsOf(m);
      return filter.team === NO_TEAM ? ids.length === 0 : ids.includes(filter.team);
    })
    .filter((m) => !q || fullName(m).toLowerCase().includes(q) || m.email.toLowerCase().includes(q))
    .sort((a, b) => fullName(a).localeCompare(fullName(b), 'sv') || a.email.localeCompare(b.email));
}

/** Tab Personer: everyone in the club in one table (teams spec §3.5, design view 3). */
export function ClubPeopleTab({ club, members, teams, checks, filter, onFilterChange, selected, onSelectedChange, run, busy, onChanged }: ClubPeopleTabProps) {
  const [search, setSearch] = useState('');
  const rows = useMemo(() => filterPeople(members, filter, checks, search), [members, filter, checks, search]);
  const count = (status: MemberStatus) => members.filter((m) => m.status === status).length;

  return (
    <div className="space-y-4">
      <SearchInput value={search} onChange={setSearch} placeholder="Sök personer..." />
      <div className="space-y-2">
        <FilterPills<PeopleFilter['role']>
          label="Roll"
          value={filter.role}
          onChange={(role) => onFilterChange({ ...filter, role })}
          options={[
            { value: 'all', label: 'Alla' },
            { value: 'COACH', label: 'Tränare' },
            { value: 'PLAYER', label: 'Spelare' },
          ]}
        />
        <FilterPills
          label="Lag"
          value={filter.team}
          onChange={(team) => onFilterChange({ ...filter, team })}
          options={[{ value: 'all', label: 'Alla' }, ...teams.map((t) => ({ value: t.id, label: t.name })), { value: NO_TEAM, label: 'Utan lag' }]}
        />
        <FilterPills<PeopleFilter['status']>
          label="Status"
          value={filter.status}
          onChange={(status) => onFilterChange({ ...filter, status })}
          options={[
            { value: 'all', label: 'Alla' },
            ...STATUS_OPTIONS.map((o) => ({ value: o.value, label: count(o.value) ? `${o.label} · ${count(o.value)}` : o.label })),
            { value: 'REMOVED', label: 'Borttagen' },
            ...(filter.status === 'NEEDS_ACTION' ? [{ value: 'NEEDS_ACTION' as const, label: 'Behöver åtgärdas' }] : []),
          ]}
        />
      </div>
      <PeopleTable
        club={club}
        rows={rows}
        members={members}
        teams={teams}
        checks={checks}
        selected={selected}
        onSelectedChange={onSelectedChange}
        run={run}
        busy={busy}
        onChanged={onChanged}
      />
    </div>
  );
}
