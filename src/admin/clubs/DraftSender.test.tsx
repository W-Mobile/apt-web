import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Club, ClubMember, Team } from './club-api';
import { DraftSender } from './DraftSender';
import { checksByMember, localDraftChecks } from './club-utils';

const mockSend = vi.fn();

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  sendInvitations: (...args: unknown[]) => mockSend(...args),
}));

const club: Club = { id: 'c1', name: 'Test Basketklubb', contactName: null, contactEmail: null, licenseLimit: 50, startDate: '2026-09-01', endDate: '2027-05-31', createdAt: '' };

const teams: Team[] = [
  { id: 'u16', clubID: 'c1', name: 'U16', createdAt: '' },
  { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
  { id: 'dam', clubID: 'c1', name: 'Dam A', createdAt: '' },
];

let seq = 0;
function member(fields: Partial<ClubMember>): ClubMember {
  seq += 1;
  return { id: `m${seq}`, clubID: 'c1', email: `p${seq}@example.com`, firstName: 'First', lastName: `Last${seq}`, role: 'PLAYER', status: 'DRAFT', coachMemberID: null, coachEmail: null, teamIDs: ['u16'], userID: null, invitedAt: null, joinedAt: null, lastActiveAt: null, createdAt: `2026-12-01T00:00:${String(seq).padStart(2, '0')}Z`, ...fields };
}

function setup(members: ClubMember[], extra: Partial<Parameters<typeof DraftSender>[0]> = {}) {
  const checks = localDraftChecks(members, teams);
  const props = {
    club,
    members,
    teams,
    checks,
    byMember: checksByMember(checks),
    validating: false,
    selected: new Set<string>(),
    onSent: vi.fn(),
    onShowErrors: vi.fn(),
    onChanged: vi.fn().mockResolvedValue(undefined),
    onNotice: vi.fn(),
    ...extra,
  };
  render(<DraftSender {...props} />);
  return props;
}

describe('DraftSender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seq = 0;
  });

  it('shows no bar without drafts', () => {
    setup([member({ status: 'JOINED' })]);
    expect(screen.queryByRole('button', { name: /Skicka inbjudningar/ })).not.toBeInTheDocument();
  });

  it('shows draft count and the rows that need action', async () => {
    const user = userEvent.setup();
    const props = setup([member({}), member({ teamIDs: [] }), member({ role: 'COACH', teamIDs: [] })]);
    expect(screen.getByText('3 utkast')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '1 behöver åtgärdas' }));
    expect(props.onShowErrors).toHaveBeenCalled();
  });

  it('confirms grouped per team, warns about a team without coach, then sends', async () => {
    const coach4 = member({ role: 'COACH', firstName: 'Coach', teamIDs: ['u16', 'u18'] });
    const playerd = member({ teamIDs: ['u16'] });
    const lucas = member({ teamIDs: ['dam'] });
    const broken = member({ email: 'bad', teamIDs: ['u16'] });
    mockSend.mockResolvedValue({
      status: 'ok',
      results: [coach4, playerd, lucas].map((m) => ({ memberID: m.id, email: m.email, status: 'invited', message: null })),
    });
    const user = userEvent.setup();
    const props = setup([coach4, playerd, lucas, broken]);

    await user.click(screen.getByRole('button', { name: 'Skicka inbjudningar' }));
    const dialog = screen.getByRole('dialog', { name: 'Skicka 1 tränar- och 2 spelarinbjudningar till Test Basketklubb?' });
    const groups = within(dialog).getAllByTestId('send-group').map((g) => g.textContent);
    expect(groups).toEqual(['U161 tränare · 1 spelare', 'U181 tränare', 'Dam A1 spelare']);
    expect(within(dialog).getByText('Dam A saknar tränare – spelarna syns inte för någon tränare förrän du lägger till en.')).toBeInTheDocument();
    expect(within(dialog).getByText('Klubben får 2 / 50 spelare.')).toBeInTheDocument();
    expect(within(dialog).getByText('1 rad med fel skickas inte och ligger kvar som utkast.')).toBeInTheDocument();
    expect(mockSend).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Skicka 3 inbjudningar' }));
    await waitFor(() => expect(mockSend).toHaveBeenCalledWith('c1', [coach4.id, playerd.id, lucas.id]));
    expect(props.onChanged).toHaveBeenCalled();
    expect(props.onSent).toHaveBeenCalled();
    expect(props.onNotice).toHaveBeenCalledWith({ kind: 'info', text: '3 inbjudningar skickade' });
  });

  it('sends only the selected rows', async () => {
    const a = member({});
    const b = member({});
    mockSend.mockResolvedValue({ status: 'ok', results: [] });
    const user = userEvent.setup();
    setup([a, b], { selected: new Set([b.id]) });
    expect(screen.getByText(/skickar 1 valda/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skicka inbjudningar' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Skicka 1 inbjudan' }));
    await waitFor(() => expect(mockSend).toHaveBeenCalledWith('c1', [b.id]));
  });

  it('warns over the licence limit without blocking', async () => {
    const sent = Array.from({ length: 50 }, () => member({ status: 'JOINED' }));
    const user = userEvent.setup();
    setup([...sent, member({})]);
    await user.click(screen.getByRole('button', { name: 'Skicka inbjudningar' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Detta ger 51 \/ 50 spelare/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Skicka 1 inbjudan' })).toBeEnabled();
  });

  it('waits for the server checks before sending', () => {
    setup([member({})], { validating: true });
    expect(screen.getByRole('button', { name: 'Skicka inbjudningar' })).toBeDisabled();
  });

  it('shows why the send failed when the backend rejects the whole call', async () => {
    mockSend.mockRejectedValue(new Error('CLUB_NOT_FOUND'));
    const user = userEvent.setup();
    const props = setup([member({})]);
    await user.click(screen.getByRole('button', { name: 'Skicka inbjudningar' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Skicka 1 inbjudan' }));
    await waitFor(() => expect(props.onNotice).toHaveBeenCalledWith({ kind: 'error', text: 'avbröts: Klubben finns inte' }));
  });
});
