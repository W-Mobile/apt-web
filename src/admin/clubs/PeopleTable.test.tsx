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

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  movePlayers: (...args: unknown[]) => mockMovePlayers(...args),
  removeMember: (...args: unknown[]) => mockRemoveMember(...args),
  resendInvitation: (...args: unknown[]) => mockResend(...args),
  deleteDrafts: (...args: unknown[]) => mockDeleteDrafts(...args),
  updateMemberName: (...args: unknown[]) => mockUpdateName(...args),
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
