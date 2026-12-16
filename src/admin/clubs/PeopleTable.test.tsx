import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { Club, ClubMember, OperationResult, Team } from './club-api';
import { PeopleTable, type PeopleTableProps } from './PeopleTable';

const mockMovePlayers = vi.fn();
const mockRemoveMember = vi.fn();
const mockResend = vi.fn();
const mockDeleteDrafts = vi.fn();
const mockUpdateName = vi.fn();
const mockSetCoachTeams = vi.fn();
const mockUpdateDraft = vi.fn();

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  movePlayers: (...args: unknown[]) => mockMovePlayers(...args),
  removeMember: (...args: unknown[]) => mockRemoveMember(...args),
  resendInvitation: (...args: unknown[]) => mockResend(...args),
  deleteDrafts: (...args: unknown[]) => mockDeleteDrafts(...args),
  updateMemberName: (...args: unknown[]) => mockUpdateName(...args),
  setCoachTeams: (...args: unknown[]) => mockSetCoachTeams(...args),
  updateDraft: (...args: unknown[]) => mockUpdateDraft(...args),
}));

const club: Club = { id: 'c1', name: 'Ågrens Basketklubb', contactName: null, contactEmail: null, licenseLimit: null, startDate: '2026-09-01', endDate: '2027-05-31', createdAt: '' };

const teams: Team[] = [
  { id: 'herr', clubID: 'c1', name: 'Herr A', createdAt: '' },
  { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
];

function member(fields: Partial<ClubMember> & { id: string }): ClubMember {
  return { clubID: 'c1', email: `${fields.id}@x.se`, firstName: fields.id, lastName: 'Test', role: 'PLAYER', status: 'JOINED', coachMemberID: null, coachEmail: null, teamIDs: ['u18'], userID: null, invitedAt: null, joinedAt: null, lastActiveAt: null, createdAt: '', ...fields };
}

const elias = member({ id: 'elias', firstName: 'Elias', lastName: 'Nordström', lastActiveAt: '2026-12-08T20:12:00Z' });
const omar = member({ id: 'omar', firstName: 'Omar', lastName: 'Haddad', status: 'INVITED' });
const draft = member({ id: 'd1', firstName: 'Melvin', lastName: 'Sjöberg', status: 'DRAFT' });
const rows = [elias, omar, draft];

const ok: OperationResult = { status: 'ok', message: null, updatedCount: 1, licensesUsed: null, licenseLimit: null, results: [] };
const run = vi.fn(async (action: () => Promise<unknown>) => {
  await action();
});

function Harness(props: Partial<PeopleTableProps>) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  return (
    <PeopleTable
      club={club}
      rows={rows}
      members={rows}
      teams={teams}
      currentTeam={teams[1]}
      checks={new Map()}
      selected={selected}
      onSelectedChange={setSelected}
      run={run}
      busy={false}
      onChanged={vi.fn().mockResolvedValue(undefined)}
      {...props}
    />
  );
}

describe('PeopleTable (team page)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMovePlayers.mockResolvedValue(ok);
    mockRemoveMember.mockResolvedValue(ok);
    mockResend.mockResolvedValue(ok);
    mockDeleteDrafts.mockResolvedValue(undefined);
  });

  it('lists name, e-mail, status and last activity', () => {
    render(<Harness />);
    const row = screen.getByText('Elias Nordström').closest('tr')!;
    expect(within(row).getByText('elias@x.se')).toBeInTheDocument();
    expect(within(row).getByText('Ansluten')).toBeInTheDocument();
    expect(within(row).getByText(/2026-12-08/)).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Senast aktiv' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Roll' })).not.toBeInTheDocument();
  });

  it('offers resend only to invited players', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Åtgärder för elias@x.se' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Flytta till annat lag', 'Redigera namn', 'Ta bort från klubben']);
    await user.click(screen.getByRole('button', { name: 'Åtgärder för omar@x.se' }));
    await user.click(screen.getByRole('menuitem', { name: 'Skicka inbjudan igen' }));
    await waitFor(() => expect(mockResend).toHaveBeenCalledWith('omar'));
  });

  it('moves one player to another team', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Åtgärder för elias@x.se' }));
    await user.click(screen.getByRole('menuitem', { name: 'Flytta till annat lag' }));

    const dialog = screen.getByRole('dialog', { name: 'Flytta 1 spelare' });
    expect(within(dialog).getByText('Elias Nordström flyttas från U18.')).toBeInTheDocument();
    const select = within(dialog).getByLabelText('Till lag');
    expect(within(select).queryByRole('option', { name: 'U18' })).not.toBeInTheDocument();
    await user.selectOptions(select, 'herr');
    expect(within(dialog).getByText(/U18:s tränare slutar se dem. Herr A:s tränare ser dem direkt/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Flytta' }));
    await waitFor(() => expect(mockMovePlayers).toHaveBeenCalledWith(['elias'], 'herr'));
  });

  it('moves selected players in bulk', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByLabelText('Markera elias@x.se'));
    await user.click(screen.getByLabelText('Markera omar@x.se'));
    const bar = screen.getByRole('toolbar', { name: 'Markerade' });
    expect(within(bar).getByText('2 valda')).toBeInTheDocument();

    await user.click(within(bar).getByRole('button', { name: 'Flytta till lag' }));
    const dialog = screen.getByRole('dialog', { name: 'Flytta 2 spelare' });
    expect(within(dialog).getByText('Elias Nordström och Omar Haddad flyttas från U18.')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText('Till lag'), 'herr');
    await user.click(within(dialog).getByRole('button', { name: 'Flytta' }));
    await waitFor(() => expect(mockMovePlayers).toHaveBeenCalledWith(['elias', 'omar'], 'herr'));
  });

  it('removes a player from the club after confirmation', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Åtgärder för elias@x.se' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ta bort från klubben' }));
    expect(mockRemoveMember).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Ta bort' }));
    await waitFor(() => expect(mockRemoveMember).toHaveBeenCalledWith('elias'));
  });

  it('deletes a draft row', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const row = screen.getByText('Melvin Sjöberg').closest('tr')!;
    expect(within(row).getByText('Utkast')).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'Åtgärder för d1@x.se' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Redigera', 'Flytta till lag', 'Ta bort']);
    await user.click(screen.getByRole('menuitem', { name: 'Ta bort' }));
    await waitFor(() => expect(mockDeleteDrafts).toHaveBeenCalledWith(['d1']));
  });

  it('bulk-removes drafts and sent players after one confirmation', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByLabelText('Markera elias@x.se'));
    await user.click(screen.getByLabelText('Markera d1@x.se'));
    await user.click(within(screen.getByRole('toolbar', { name: 'Markerade' })).getByRole('button', { name: 'Ta bort' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ta bort' }));
    await waitFor(() => expect(mockDeleteDrafts).toHaveBeenCalledWith(['d1']));
    expect(mockRemoveMember).toHaveBeenCalledWith('elias');
  });
});

describe('PeopleTable (coaches, club mode)', () => {
  const allTeams: Team[] = [...teams, { id: 'dam', clubID: 'c1', name: 'Dam A', createdAt: '' }];
  const andreas = member({ id: 'andreas', firstName: 'Andreas', lastName: 'Ågren', role: 'COACH', teamIDs: ['herr', 'u18'] });
  const jonas = member({ id: 'jonas', firstName: 'Jonas', lastName: 'Ek', role: 'COACH', teamIDs: ['u18'] });
  const idaDraft = member({ id: 'ida', firstName: 'Ida', lastName: 'Persson', role: 'COACH', status: 'DRAFT', teamIDs: [] });
  const people = [andreas, jonas, idaDraft, elias];

  function ClubHarness() {
    const [selected, setSelected] = useState<Set<string>>(new Set());
    return (
      <PeopleTable
        club={club}
        rows={people}
        members={people}
        teams={allTeams}
        checks={new Map()}
        selected={selected}
        onSelectedChange={setSelected}
        run={run}
        busy={false}
        onChanged={vi.fn().mockResolvedValue(undefined)}
      />
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockSetCoachTeams.mockResolvedValue(ok);
    mockRemoveMember.mockResolvedValue(ok);
  });

  it('edits the teams of a coach', async () => {
    const user = userEvent.setup();
    render(<ClubHarness />);
    await user.click(screen.getByRole('button', { name: 'Åtgärder för andreas@x.se' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Ändra lag', 'Redigera namn', 'Ta bort från klubben']);
    await user.click(screen.getByRole('menuitem', { name: 'Ändra lag' }));

    const dialog = screen.getByRole('dialog', { name: 'Lag för Andreas Ågren' });
    expect(within(dialog).getByText('Tränaren ser spelarna i alla lag som är valda.')).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: /Herr A/ })).toBeChecked();
    expect(within(dialog).getByText('1 spelare · även Jonas Ek')).toBeInTheDocument();
    expect(within(dialog).getByText('0 spelare · saknar tränare')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('checkbox', { name: /Herr A/ }));
    await user.click(within(dialog).getByRole('checkbox', { name: /Dam A/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Spara' }));
    await waitFor(() => expect(mockSetCoachTeams).toHaveBeenCalledWith('andreas', ['u18', 'dam']));
  });

  it('removes a coach from the club without asking for reassignment', async () => {
    const user = userEvent.setup();
    render(<ClubHarness />);
    await user.click(screen.getByRole('button', { name: 'Åtgärder för jonas@x.se' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ta bort från klubben' }));

    const dialog = screen.getByRole('dialog', { name: 'Ta bort Jonas Ek från klubben?' });
    expect(within(dialog).getByText('Jonas tas bort från U18 och får inte längre se spelarnas träning. Spelarna stannar i laget.')).toBeInTheDocument();
    expect(within(dialog).getByText('Efter detta har U18 kvar 1 tränare (Andreas Ågren).')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ta bort från klubben' }));
    await waitFor(() => expect(mockRemoveMember).toHaveBeenCalledWith('jonas'));
  });

  it('warns when a team is left without coach', async () => {
    const user = userEvent.setup();
    render(<ClubHarness />);
    await user.click(screen.getByRole('button', { name: 'Åtgärder för andreas@x.se' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ta bort från klubben' }));
    const dialog = screen.getByRole('dialog', { name: 'Ta bort Andreas Ågren från klubben?' });
    expect(within(dialog).getByText('Efter detta saknar Herr A tränare.')).toBeInTheDocument();
  });

  it('adds selected coaches to a team, keeping their other teams', async () => {
    const user = userEvent.setup();
    render(<ClubHarness />);
    await user.click(screen.getByLabelText('Markera jonas@x.se'));
    await user.click(screen.getByLabelText('Markera ida@x.se'));
    const bar = screen.getByRole('toolbar', { name: 'Markerade' });
    expect(within(bar).queryByRole('button', { name: 'Flytta till lag' })).not.toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Lägg till i lag' }));

    const dialog = screen.getByRole('dialog', { name: 'Lägg till 2 tränare i lag' });
    await user.selectOptions(within(dialog).getByLabelText('Lag'), 'dam');
    await user.click(within(dialog).getByRole('button', { name: 'Lägg till' }));
    await waitFor(() => expect(mockSetCoachTeams).toHaveBeenCalledWith('jonas', ['u18', 'dam']));
    expect(mockSetCoachTeams).toHaveBeenCalledWith('ida', ['dam']);
  });

  it('offers Ändra lag and Ta bort on a coach draft', async () => {
    const user = userEvent.setup();
    render(<ClubHarness />);
    await user.click(screen.getByRole('button', { name: 'Åtgärder för ida@x.se' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Redigera', 'Ändra lag', 'Ta bort']);
  });

  it('edits a draft row', async () => {
    mockUpdateDraft.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<ClubHarness />);
    await user.click(screen.getByRole('button', { name: 'Åtgärder för ida@x.se' }));
    await user.click(screen.getByRole('menuitem', { name: 'Redigera' }));
    const dialog = screen.getByRole('dialog', { name: 'Redigera utkast' });
    const email = within(dialog).getByLabelText('E-post');
    await user.clear(email);
    await user.type(email, 'ida.persson@outlook.com');
    await user.click(within(dialog).getByRole('button', { name: 'Spara' }));
    await waitFor(() => expect(mockUpdateDraft).toHaveBeenCalledWith('ida', { email: 'ida.persson@outlook.com', firstName: 'Ida', lastName: 'Persson' }));
  });
});
