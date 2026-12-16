import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { Club, ClubMember, DraftCheck, Team } from './club-api';
import { ClubPeopleTab, type PeopleFilter } from './ClubPeopleTab';
import { checksByMember, localDraftChecks } from './club-utils';

const mockUpdateDraft = vi.fn();

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  updateDraft: (...args: unknown[]) => mockUpdateDraft(...args),
}));

const club: Club = { id: 'c1', name: 'Ågrens Basketklubb', contactName: null, contactEmail: null, licenseLimit: null, startDate: '2026-09-01', endDate: '2027-05-31', createdAt: '' };

const teams: Team[] = [
  { id: 'u16', clubID: 'c1', name: 'U16', createdAt: '' },
  { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
];

function member(fields: Partial<ClubMember> & { id: string }): ClubMember {
  return { clubID: 'c1', email: `${fields.id}@x.se`, firstName: fields.id, lastName: 'Test', role: 'PLAYER', status: 'JOINED', coachMemberID: null, coachEmail: null, teamIDs: ['u16'], userID: null, invitedAt: null, joinedAt: null, lastActiveAt: null, createdAt: '', ...fields };
}

const ida = member({ id: 'ida', firstName: 'Ida', lastName: 'Persson', role: 'COACH', status: 'DRAFT', teamIDs: ['u16', 'u18'] });
const sara = member({ id: 'sara', firstName: 'Sara', lastName: 'Lind', role: 'COACH', status: 'INVITED', teamIDs: [] });
const melvin = member({ id: 'melvin', firstName: 'Melvin', lastName: 'Sjöberg', status: 'DRAFT' });
const hugo = member({ id: 'hugo', firstName: 'Hugo', lastName: 'Ek', status: 'DRAFT', teamIDs: [] });
const noah = member({ id: 'noah', firstName: 'Noah', lastName: 'Berg', teamIDs: ['u18'] });
const gone = member({ id: 'gone', firstName: 'Borta', lastName: 'Spelare', status: 'REMOVED', teamIDs: [] });
const members = [ida, sara, melvin, hugo, noah, gone];

const run = vi.fn(async (action: () => Promise<unknown>) => {
  await action();
});

function Harness({ initialFilter }: { initialFilter?: Partial<PeopleFilter> }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<PeopleFilter>({ role: 'all', team: 'all', status: 'all', ...initialFilter });
  const checks: DraftCheck[] = localDraftChecks(members, teams);
  return (
    <ClubPeopleTab
      club={club}
      members={members}
      teams={teams}
      checks={checksByMember(checks)}
      filter={filter}
      onFilterChange={setFilter}
      selected={selected}
      onSelectedChange={setSelected}
      run={run}
      busy={false}
      onChanged={vi.fn().mockResolvedValue(undefined)}
    />
  );
}

const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[1].textContent);

describe('ClubPeopleTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateDraft.mockResolvedValue(undefined);
  });

  it('shows everyone except removed people, with role and team chips', () => {
    render(<Harness />);
    expect(names()).toEqual(['Hugo Ek', 'Ida Persson', 'Melvin Sjöberg', 'Noah Berg', 'Sara Lind']);
    const idaRow = screen.getByText('Ida Persson').closest('tr')!;
    expect(within(idaRow).getByText('Tränare')).toBeInTheDocument();
    expect(within(idaRow).getByText('U16')).toBeInTheDocument();
    expect(within(idaRow).getByText('U18')).toBeInTheDocument();
    const saraRow = screen.getByText('Sara Lind').closest('tr')!;
    expect(within(saraRow).getByText('–')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Roll' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Lag' })).toBeInTheDocument();
  });

  it('filters on role, team and Utan lag', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const roleFilter = screen.getByRole('group', { name: 'Roll' });
    await user.click(within(roleFilter).getByRole('button', { name: 'Tränare' }));
    expect(names()).toEqual(['Ida Persson', 'Sara Lind']);
    await user.click(within(roleFilter).getByRole('button', { name: 'Alla' }));

    const teamFilter = screen.getByRole('group', { name: 'Lag' });
    await user.click(within(teamFilter).getByRole('button', { name: 'U18' }));
    expect(names()).toEqual(['Ida Persson', 'Noah Berg']);
    await user.click(within(teamFilter).getByRole('button', { name: 'Utan lag' }));
    expect(names()).toEqual(['Hugo Ek', 'Sara Lind']);
  });

  it('filters on status with counts, including removed people', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const statusFilter = screen.getByRole('group', { name: 'Status' });
    await user.click(within(statusFilter).getByRole('button', { name: 'Utkast · 3' }));
    expect(names()).toEqual(['Hugo Ek', 'Ida Persson', 'Melvin Sjöberg']);
    await user.click(within(statusFilter).getByRole('button', { name: 'Borttagen' }));
    expect(names()).toEqual(['Borta Spelare']);
  });

  it('searches on name and e-mail', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByPlaceholderText('Sök personer...'), 'noah@');
    expect(names()).toEqual(['Noah Berg']);
  });

  it('shows Välj lag. on a player draft without team and sets the team inline', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const row = screen.getByText('Hugo Ek').closest('tr')!;
    expect(within(row).getByText('Välj lag.')).toBeInTheDocument();
    await user.selectOptions(within(row).getByLabelText('Lag för hugo@x.se'), 'u18');
    await waitFor(() => expect(mockUpdateDraft).toHaveBeenCalledWith('hugo', { teamIDs: ['u18'] }));
  });

  it('shows only rows that need action', () => {
    render(<Harness initialFilter={{ status: 'NEEDS_ACTION' }} />);
    expect(names()).toEqual(['Hugo Ek']);
  });
});
