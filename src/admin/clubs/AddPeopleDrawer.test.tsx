import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClubMember, Team } from './club-api';
import { AddPeopleDrawer } from './AddPeopleDrawer';

const mockCreateDraft = vi.fn();
const mockCreateTeam = vi.fn();

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  createDraft: (...args: unknown[]) => mockCreateDraft(...args),
  createTeam: (...args: unknown[]) => mockCreateTeam(...args),
}));

vi.mock('../contexts/NavigationGuardContext', () => ({
  useNavigationGuard: () => ({ navigate: vi.fn(), setDirty: vi.fn() }),
}));

const teams: Team[] = [
  { id: 'u16', clubID: 'c1', name: 'U16', createdAt: '' },
  { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
];

let seq = 0;
function draftFrom(input: { email: string; firstName: string; lastName: string; role: string; teamIDs: string[] }): ClubMember {
  seq += 1;
  return { id: `d${seq}`, clubID: 'c1', email: input.email.toLowerCase(), firstName: input.firstName, lastName: input.lastName, role: input.role as ClubMember['role'], status: 'DRAFT', coachMemberID: null, coachEmail: null, teamIDs: input.teamIDs, userID: null, invitedAt: null, joinedAt: null, lastActiveAt: null, createdAt: '' };
}

function renderDrawer(props: Partial<Parameters<typeof AddPeopleDrawer>[0]> = {}) {
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(<AddPeopleDrawer clubId="c1" clubName="Test Basketklubb" teams={teams} onClose={vi.fn()} onChanged={onChanged} {...props} />);
  return { onChanged, drawer: screen.getByRole('dialog', { name: 'Lägg till personer' }) };
}

async function fillPerson(user: ReturnType<typeof userEvent.setup>, drawer: HTMLElement, email: string, first: string, last: string) {
  await user.type(within(drawer).getByLabelText('E-post'), email);
  await user.type(within(drawer).getByLabelText('Förnamn'), first);
  await user.type(within(drawer).getByLabelText('Efternamn'), last);
  await user.click(within(drawer).getByRole('button', { name: 'Lägg till' }));
}

describe('AddPeopleDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seq = 0;
    mockCreateDraft.mockImplementation(async (input) => draftFrom(input));
  });

  it('defaults to Spelare and requires a team for a player', async () => {
    const user = userEvent.setup();
    const { drawer } = renderDrawer();
    expect(within(drawer).getByRole('radio', { name: 'Spelare' })).toHaveAttribute('aria-checked', 'true');

    await fillPerson(user, drawer, 'playerd@example.com', 'Player', 'Delta');
    expect(within(drawer).getByText('Välj lag.')).toBeInTheDocument();
    expect(mockCreateDraft).not.toHaveBeenCalled();
  });

  it('saves each row as a draft and keeps role and team for the next one', async () => {
    const user = userEvent.setup();
    const { drawer, onChanged } = renderDrawer();
    await user.selectOptions(within(drawer).getByLabelText('Lag'), 'u16');

    await fillPerson(user, drawer, 'playerd@example.com', 'Player', 'Delta');
    await waitFor(() =>
      expect(mockCreateDraft).toHaveBeenCalledWith({ clubID: 'c1', email: 'playerd@example.com', firstName: 'Player', lastName: 'Delta', role: 'PLAYER', teamIDs: ['u16'] }),
    );
    expect(onChanged).toHaveBeenCalled();
    expect(within(drawer).getByLabelText('E-post')).toHaveValue('');
    expect(within(drawer).getByLabelText('Lag')).toHaveValue('u16');

    await fillPerson(user, drawer, 'playerg@example.com', 'Player', 'Golf');
    await waitFor(() => expect(mockCreateDraft).toHaveBeenLastCalledWith(expect.objectContaining({ role: 'PLAYER', teamIDs: ['u16'] })));

    const added = within(drawer).getByRole('list', { name: 'Tillagda nu' });
    expect(within(drawer).getByText('Tillagda nu · 2')).toBeInTheDocument();
    expect(within(added).getByText('Player Delta')).toBeInTheDocument();
    expect(within(added).getByText('playerd@example.com · U16')).toBeInTheDocument();
  });

  it('preselects the team and role it was opened with', () => {
    const { drawer } = renderDrawer({ initialRole: 'COACH', initialTeamIds: ['u18'] });
    expect(within(drawer).getByRole('radio', { name: 'Tränare' })).toHaveAttribute('aria-checked', 'true');
    expect(within(drawer).getByRole('checkbox', { name: 'U18' })).toBeChecked();
    expect(within(drawer).getByRole('checkbox', { name: 'U16' })).not.toBeChecked();
  });

  it('lets a coach have several teams or none', async () => {
    const user = userEvent.setup();
    const { drawer } = renderDrawer();
    await user.click(within(drawer).getByRole('radio', { name: 'Tränare' }));
    expect(within(drawer).getByText(/En tränare utan lag kan bjudas in/)).toBeInTheDocument();

    await fillPerson(user, drawer, 'coach3@example.com', 'Coach', 'Three');
    await waitFor(() => expect(mockCreateDraft).toHaveBeenLastCalledWith(expect.objectContaining({ role: 'COACH', teamIDs: [] })));

    await user.click(within(drawer).getByRole('checkbox', { name: 'U16' }));
    await user.click(within(drawer).getByRole('checkbox', { name: 'U18' }));
    await fillPerson(user, drawer, 'coach4@example.com', 'Coach', 'Four');
    await waitFor(() => expect(mockCreateDraft).toHaveBeenLastCalledWith(expect.objectContaining({ role: 'COACH', teamIDs: ['u16', 'u18'] })));
  });

  it('creates a new team inline and selects it', async () => {
    mockCreateTeam.mockResolvedValue({ teamID: 'dam', name: 'Dam A' });
    const user = userEvent.setup();
    const { drawer, onChanged } = renderDrawer();
    await user.click(within(drawer).getByRole('button', { name: '+ Nytt lag' }));
    await user.type(within(drawer).getByLabelText('Nytt lagnamn'), 'Dam A');
    await user.click(within(drawer).getByRole('button', { name: 'Skapa' }));

    await waitFor(() => expect(mockCreateTeam).toHaveBeenCalledWith('c1', 'Dam A'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('rejects a new team name that already exists', async () => {
    const user = userEvent.setup();
    const { drawer } = renderDrawer();
    await user.click(within(drawer).getByRole('button', { name: '+ Nytt lag' }));
    await user.type(within(drawer).getByLabelText('Nytt lagnamn'), 'u16');
    expect(within(drawer).getByText('Det finns redan ett lag som heter u16.')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Skapa' })).toBeDisabled();
  });

  it('creates one draft when Enter is pressed twice', async () => {
    let finish: (value: ClubMember) => void = () => {};
    mockCreateDraft.mockImplementation((input) => new Promise<ClubMember>((resolve) => { finish = () => resolve(draftFrom(input)); }));
    const user = userEvent.setup();
    const { drawer } = renderDrawer({ initialTeamIds: ['u16'] });
    await user.type(within(drawer).getByLabelText('E-post'), 'a@example.com');
    await user.type(within(drawer).getByLabelText('Förnamn'), 'Player');
    await user.type(within(drawer).getByLabelText('Efternamn'), 'One{Enter}{Enter}');
    expect(mockCreateDraft).toHaveBeenCalledTimes(1);
    finish(draftFrom({ email: 'a@example.com', firstName: 'Player', lastName: 'One', role: 'PLAYER', teamIDs: ['u16'] }));
    await waitFor(() => expect(within(drawer).getByLabelText('E-post')).toHaveValue(''));
  });
});
