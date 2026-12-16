import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClubMember, Team } from './club-api';
import { ClubTeamsTab } from './ClubTeamsTab';

const mockCreateTeam = vi.fn();

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  createTeam: (...args: unknown[]) => mockCreateTeam(...args),
}));

let seq = 0;
function member(fields: Partial<ClubMember>): ClubMember {
  seq += 1;
  return { id: `m${seq}`, clubID: 'c1', email: `p${seq}@example.com`, firstName: 'First', lastName: `Last${seq}`, role: 'PLAYER', status: 'JOINED', coachMemberID: null, coachEmail: null, teamIDs: [], userID: null, invitedAt: null, joinedAt: null, lastActiveAt: null, createdAt: '', ...fields };
}

const teams: Team[] = [
  { id: 'herr', clubID: 'c1', name: 'Herr A', createdAt: '' },
  { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
  { id: 'dam', clubID: 'c1', name: 'Dam A', createdAt: '' },
];

const coach = (first: string, last: string, teamIDs: string[]) => member({ role: 'COACH', firstName: first, lastName: last, teamIDs });

const members = [
  coach('Coach', 'One', ['herr', 'u18']),
  coach('Coach', 'Two', ['u18']),
  coach('Coach', 'Three', ['u18']),
  coach('Coach', 'Four', ['u18']),
  coach('Coach', 'Five', ['u18']),
  member({ teamIDs: ['herr'] }),
  member({ teamIDs: ['u18'], status: 'INVITED' }),
  member({ teamIDs: ['u18'], status: 'DRAFT' }),
  member({ teamIDs: ['u18'], status: 'DRAFT' }),
  member({ teamIDs: ['dam'] }),
];

function card(name: string) {
  return screen.getByRole('button', { name: new RegExp(`^${name}`) });
}

describe('ClubTeamsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a card per team with coaches, players and drafts', () => {
    render(<ClubTeamsTab clubId="c1" members={members} teams={teams} onChanged={vi.fn()} onOpenTeam={vi.fn()} />);

    const herr = card('Herr A');
    expect(within(herr).getByText('Coach One')).toBeInTheDocument();
    expect(within(herr).getByText('1 spelare')).toBeInTheDocument();

    const u18 = card('U18');
    expect(within(u18).getAllByTestId('team-coach')).toHaveLength(3);
    expect(within(u18).getByText('+2')).toBeInTheDocument();
    expect(within(u18).getByText('1 spelare · 2 utkast')).toBeInTheDocument();
  });

  it('flags a team without coach', () => {
    render(<ClubTeamsTab clubId="c1" members={members} teams={teams} onChanged={vi.fn()} onOpenTeam={vi.fn()} />);
    expect(within(card('Dam A')).getByText('Saknar tränare')).toBeInTheDocument();
    expect(within(card('Herr A')).queryByText('Saknar tränare')).not.toBeInTheDocument();
  });

  it('opens the team page when a card is clicked', async () => {
    const onOpenTeam = vi.fn();
    const user = userEvent.setup();
    render(<ClubTeamsTab clubId="c1" members={members} teams={teams} onChanged={vi.fn()} onOpenTeam={onOpenTeam} />);
    await user.click(card('U18'));
    expect(onOpenTeam).toHaveBeenCalledWith('u18');
  });

  it('creates a team from the Nytt lag modal', async () => {
    mockCreateTeam.mockResolvedValue({ teamID: 'u16', name: 'U16' });
    const onChanged = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<ClubTeamsTab clubId="c1" members={members} teams={teams} onChanged={onChanged} onOpenTeam={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Nytt lag' }));
    const dialog = screen.getByRole('dialog', { name: 'Nytt lag' });
    await user.type(within(dialog).getByLabelText('Lagnamn'), 'U16');
    await user.click(within(dialog).getByRole('button', { name: 'Skapa lag' }));

    await waitFor(() => expect(mockCreateTeam).toHaveBeenCalledWith('c1', 'U16'));
    expect(onChanged).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('rejects a duplicate team name in any letter case', async () => {
    const user = userEvent.setup();
    render(<ClubTeamsTab clubId="c1" members={members} teams={teams} onChanged={vi.fn()} onOpenTeam={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Nytt lag' }));
    const dialog = screen.getByRole('dialog', { name: 'Nytt lag' });
    await user.type(within(dialog).getByLabelText('Lagnamn'), 'u18');

    expect(within(dialog).getByText('Det finns redan ett lag som heter U18.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Skapa lag' })).toBeDisabled();
  });

  it('shows the backend error when the name was taken meanwhile', async () => {
    mockCreateTeam.mockRejectedValue(new Error('TEAM_NAME_TAKEN'));
    const user = userEvent.setup();
    render(<ClubTeamsTab clubId="c1" members={members} teams={teams} onChanged={vi.fn()} onOpenTeam={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Nytt lag' }));
    const dialog = screen.getByRole('dialog', { name: 'Nytt lag' });
    await user.type(within(dialog).getByLabelText('Lagnamn'), 'U14');
    await user.click(within(dialog).getByRole('button', { name: 'Skapa lag' }));

    expect(await within(dialog).findByText('Det finns redan ett lag med det namnet')).toBeInTheDocument();
  });

  it('shows the empty state for a club without teams', async () => {
    const user = userEvent.setup();
    render(<ClubTeamsTab clubId="c1" members={[]} teams={[]} onChanged={vi.fn()} onOpenTeam={vi.fn()} />);

    expect(screen.getByText('Inga lag ännu')).toBeInTheDocument();
    expect(screen.getByText(/Skapa klubbens första lag för att kunna lägga till spelare\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nytt lag' }));
    expect(screen.getByRole('dialog', { name: 'Nytt lag' })).toBeInTheDocument();
  });
});
