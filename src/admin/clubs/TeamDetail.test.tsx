import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Club, ClubMember, Team } from './club-api';
import { TeamDetail } from './TeamDetail';

const mockGetClub = vi.fn();
const mockListMembers = vi.fn();
const mockListTeams = vi.fn();
const mockRemoveTeamCoach = vi.fn();
const mockAddTeamCoaches = vi.fn();
const mockRenameTeam = vi.fn();
const mockValidate = vi.fn();
const mockDeleteTeam = vi.fn();
const mockNavigate = vi.fn();

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  getClub: (...args: unknown[]) => mockGetClub(...args),
  listClubMembers: (...args: unknown[]) => mockListMembers(...args),
  listTeams: (...args: unknown[]) => mockListTeams(...args),
  removeTeamCoach: (...args: unknown[]) => mockRemoveTeamCoach(...args),
  addTeamCoaches: (...args: unknown[]) => mockAddTeamCoaches(...args),
  renameTeam: (...args: unknown[]) => mockRenameTeam(...args),
  deleteTeam: (...args: unknown[]) => mockDeleteTeam(...args),
  validateDrafts: (...args: unknown[]) => mockValidate(...args),
}));

vi.mock('../contexts/NavigationGuardContext', () => ({
  useNavigationGuard: () => ({ navigate: mockNavigate, setDirty: vi.fn() }),
}));

const club: Club = { id: 'c1', name: 'Ågrens Basketklubb', contactName: null, contactEmail: null, licenseLimit: null, startDate: '2026-09-01', endDate: '2027-05-31', createdAt: '' };

const teams: Team[] = [
  { id: 'herr', clubID: 'c1', name: 'Herr A', createdAt: '' },
  { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
  { id: 'u16', clubID: 'c1', name: 'U16', createdAt: '' },
];

function member(fields: Partial<ClubMember> & { id: string }): ClubMember {
  return { clubID: 'c1', email: `${fields.id}@x.se`, firstName: fields.id, lastName: 'Test', role: 'PLAYER', status: 'JOINED', coachMemberID: null, coachEmail: null, teamIDs: ['u18'], userID: null, invitedAt: null, joinedAt: null, lastActiveAt: null, createdAt: '', ...fields };
}

const andreas = member({ id: 'andreas', firstName: 'Andreas', lastName: 'Ågren', role: 'COACH', teamIDs: ['herr', 'u18'] });
const jonas = member({ id: 'jonas', firstName: 'Jonas', lastName: 'Ek', role: 'COACH', teamIDs: ['u18'] });
const sara = member({ id: 'sara', firstName: 'Sara', lastName: 'Lind', role: 'COACH', status: 'INVITED', teamIDs: ['u16'] });
const elias = member({ id: 'elias', firstName: 'Elias', lastName: 'Nordström', lastActiveAt: '2026-12-08T20:12:00Z' });
const omar = member({ id: 'omar', firstName: 'Omar', lastName: 'Haddad', status: 'INVITED' });
const leo = member({ id: 'leo', firstName: 'Leo', lastName: 'Karlsson', teamIDs: ['u16'] });
const members = [andreas, jonas, sara, elias, omar, leo];

const ok = { status: 'ok', message: null, updatedCount: 1, licensesUsed: null, licenseLimit: null, results: [] };

function renderTeam(teamId = 'u18') {
  return render(
    <MemoryRouter initialEntries={[`/admin/clubs/c1/teams/${teamId}`]}>
      <Routes>
        <Route path="/admin/clubs/:id/teams/:teamId" element={<TeamDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('TeamDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClub.mockResolvedValue(club);
    mockListTeams.mockResolvedValue(teams);
    mockListMembers.mockResolvedValue(members);
    mockValidate.mockResolvedValue([]);
  });

  it('shows breadcrumb, team name and counts', async () => {
    renderTeam();
    expect(await screen.findByRole('heading', { name: 'U18' })).toBeInTheDocument();
    const crumbs = screen.getByRole('navigation', { name: 'Brödsmulor' });
    expect(within(crumbs).getByText('Klubbar')).toBeInTheDocument();
    expect(within(crumbs).getByText('Ågrens Basketklubb')).toBeInTheDocument();
    expect(screen.getByText('2 spelare · 2 tränare')).toBeInTheDocument();
  });

  it('lists the coaches with their other teams', async () => {
    renderTeam();
    const coaches = await screen.findByRole('region', { name: 'Tränare' });
    const andreasRow = within(coaches).getByText('Andreas Ågren').closest('li')!;
    expect(within(andreasRow).getByText('Även Herr A')).toBeInTheDocument();
    const jonasRow = within(coaches).getByText('Jonas Ek').closest('li')!;
    expect(within(jonasRow).getByText('Bara U18')).toBeInTheDocument();
    expect(within(coaches).queryByText('Sara Lind')).not.toBeInTheDocument();
  });

  it('removes a coach from the team without confirmation', async () => {
    mockRemoveTeamCoach.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderTeam();
    const coaches = await screen.findByRole('region', { name: 'Tränare' });
    const jonasRow = within(coaches).getByText('Jonas Ek').closest('li')!;
    await user.click(within(jonasRow).getByRole('button', { name: 'Ta bort från laget' }));

    await waitFor(() => expect(mockRemoveTeamCoach).toHaveBeenCalledWith('u18', 'jonas'));
    expect(await screen.findByText('Jonas Ek är borttagen från U18.')).toBeInTheDocument();
    expect(mockListMembers).toHaveBeenCalledTimes(2);
  });

  it('lists only the team players and filters them by search', async () => {
    const user = userEvent.setup();
    renderTeam();
    const players = await screen.findByRole('region', { name: 'Spelare' });
    expect(within(players).getByText('Elias Nordström')).toBeInTheDocument();
    expect(within(players).getByText('Omar Haddad')).toBeInTheDocument();
    expect(within(players).queryByText('Leo Karlsson')).not.toBeInTheDocument();

    await user.type(within(players).getByPlaceholderText('Sök spelare...'), 'omar');
    expect(within(players).queryByText('Elias Nordström')).not.toBeInTheDocument();
    expect(within(players).getByText('Omar Haddad')).toBeInTheDocument();
  });

  it('adds existing club coaches to the team', async () => {
    mockAddTeamCoaches.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderTeam();
    await user.click(await screen.findByRole('button', { name: 'Lägg till tränare' }));

    const dialog = screen.getByRole('dialog', { name: 'Lägg till tränare i U18' });
    expect(within(dialog).queryByText('Jonas Ek')).not.toBeInTheDocument();
    const saraOption = within(dialog).getByRole('checkbox', { name: /Sara Lind/ });
    expect(within(dialog).getByText('Inbjuden · U16')).toBeInTheDocument();
    const confirm = within(dialog).getByRole('button', { name: /Lägg till 0 tränare/ });
    expect(confirm).toBeDisabled();

    await user.click(saraOption);
    await user.click(within(dialog).getByRole('button', { name: 'Lägg till 1 tränare' }));
    await waitFor(() => expect(mockAddTeamCoaches).toHaveBeenCalledWith('u18', ['sara']));
  });

  it('renames the team', async () => {
    mockRenameTeam.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderTeam();
    await user.click(await screen.findByRole('button', { name: 'Lagmeny' }));
    await user.click(screen.getByRole('menuitem', { name: 'Byt namn' }));
    const dialog = screen.getByRole('dialog', { name: 'Byt namn' });
    const input = within(dialog).getByLabelText('Lagnamn');
    expect(input).toHaveValue('U18');
    await user.clear(input);
    await user.type(input, 'U19');
    await user.click(within(dialog).getByRole('button', { name: 'Spara' }));
    await waitFor(() => expect(mockRenameTeam).toHaveBeenCalledWith('u18', 'U19'));
  });

  it('moves the players before deleting a team that has players', async () => {
    mockDeleteTeam.mockResolvedValue({ status: 'ok', message: null, team: null, movedCount: 3 });
    mockListMembers.mockResolvedValue([...members, member({ id: 'd1', status: 'DRAFT' })]);
    const user = userEvent.setup();
    renderTeam();
    await user.click(await screen.findByRole('button', { name: 'Lagmeny' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ta bort lag' }));

    const dialog = screen.getByRole('dialog', { name: 'Ta bort U18?' });
    expect(within(dialog).getByText('U18 har 2 spelare och 1 utkast. Flytta dem till ett annat lag innan laget tas bort.')).toBeInTheDocument();
    const confirm = within(dialog).getByRole('button', { name: 'Flytta och ta bort lag' });
    expect(confirm).toBeDisabled();
    await user.selectOptions(within(dialog).getByLabelText('Flytta spelarna till'), 'herr');
    await user.click(confirm);

    await waitFor(() => expect(mockDeleteTeam).toHaveBeenCalledWith('u18', 'herr'));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/admin/clubs/c1'));
  });

  it('deletes a team without players after a confirmation', async () => {
    mockDeleteTeam.mockResolvedValue({ status: 'ok', message: null, team: null, movedCount: 0 });
    mockListMembers.mockResolvedValue([andreas, jonas, elias]);
    const user = userEvent.setup();
    renderTeam('u16');
    await user.click(await screen.findByRole('button', { name: 'Lagmeny' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ta bort lag' }));

    const dialog = screen.getByRole('dialog', { name: 'Ta bort U16?' });
    expect(within(dialog).queryByLabelText('Flytta spelarna till')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ta bort lag' }));
    await waitFor(() => expect(mockDeleteTeam).toHaveBeenCalledWith('u16', null));
  });

  it('opens the drawer with role Spelare and this team preselected', async () => {
    const user = userEvent.setup();
    renderTeam();
    await user.click(await screen.findByRole('button', { name: 'Lägg till spelare' }));
    const drawer = screen.getByRole('dialog', { name: 'Lägg till personer' });
    expect(within(drawer).getByRole('radio', { name: 'Spelare' })).toHaveAttribute('aria-checked', 'true');
    expect(within(drawer).getByLabelText('Lag')).toHaveValue('u18');
    expect(screen.getByRole('heading', { name: 'U18' })).toBeInTheDocument();
  });

  it('invites a new coach to this team from the add-coach picker', async () => {
    const user = userEvent.setup();
    renderTeam();
    await user.click(await screen.findByRole('button', { name: 'Lägg till tränare' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Lägg till tränare i U18' })).getByRole('button', { name: 'Bjud in ny tränare' }));
    const drawer = screen.getByRole('dialog', { name: 'Lägg till personer' });
    expect(within(drawer).getByRole('radio', { name: 'Tränare' })).toHaveAttribute('aria-checked', 'true');
    expect(within(drawer).getByRole('checkbox', { name: 'U18' })).toBeChecked();
    expect(screen.queryByRole('dialog', { name: 'Lägg till tränare i U18' })).not.toBeInTheDocument();
  });

  it('shows a send bar for the team drafts', async () => {
    mockListMembers.mockResolvedValue([...members, member({ id: 'd1', status: 'DRAFT' }), member({ id: 'd2', status: 'DRAFT', teamIDs: ['u16'] })]);
    renderTeam();
    expect(await screen.findByText('1 utkast')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skicka inbjudningar' })).toBeInTheDocument();
  });
});
