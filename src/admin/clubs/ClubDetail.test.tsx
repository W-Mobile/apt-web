import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Club, ClubMember, Team } from './club-api';
import { ClubDetail } from './ClubDetail';

const mockGetClub = vi.fn();
const mockListMembers = vi.fn();
const mockListTeams = vi.fn();
const mockValidate = vi.fn();
const mockImport = vi.fn();

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  getClub: (...args: unknown[]) => mockGetClub(...args),
  listClubMembers: (...args: unknown[]) => mockListMembers(...args),
  listTeams: (...args: unknown[]) => mockListTeams(...args),
  validateDrafts: (...args: unknown[]) => mockValidate(...args),
  importDrafts: (...args: unknown[]) => mockImport(...args),
}));

vi.mock('../contexts/NavigationGuardContext', () => ({
  useNavigationGuard: () => ({ navigate: vi.fn(), setDirty: vi.fn() }),
}));

const club: Club = { id: 'c1', name: 'Test Basketklubb', contactName: null, contactEmail: null, licenseLimit: null, startDate: '2026-09-01', endDate: '2027-05-31', createdAt: '' };

let seq = 0;
function member(fields: Partial<ClubMember>): ClubMember {
  seq += 1;
  return { id: `m${seq}`, clubID: 'c1', email: `p${seq}@example.com`, firstName: 'First', lastName: `Last${seq}`, role: 'PLAYER', status: 'JOINED', coachMemberID: null, coachEmail: null, teamIDs: ['u18'], userID: null, invitedAt: null, joinedAt: null, lastActiveAt: null, createdAt: '', ...fields };
}

const teams: Team[] = [
  { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
  { id: 'u16', clubID: 'c1', name: 'U16', createdAt: '' },
];

function renderDetail(path = '/admin/clubs/c1') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/clubs/:id" element={<ClubDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ClubDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seq = 0;
    mockGetClub.mockResolvedValue(club);
    mockListTeams.mockResolvedValue(teams);
    mockValidate.mockResolvedValue([]);
    mockListMembers.mockResolvedValue([
      member({ role: 'COACH' }),
      member({}),
      member({ status: 'INVITED' }),
      member({ status: 'DRAFT', teamIDs: ['u16'] }),
    ]);
  });

  it('shows four stat tiles and no subtitle line', async () => {
    renderDetail();
    expect(await screen.findByRole('heading', { name: 'Test Basketklubb' })).toBeInTheDocument();
    const tiles = screen.getByTestId('club-tiles');
    expect(within(tiles).getAllByTestId('stat-tile').map((t) => t.textContent)).toEqual([
      '2 · ObegränsatSpelare',
      '2Lag',
      '1Tränare',
      '2027-05-31Slutdatum',
    ]);
    expect(screen.queryByText(/klubbcoacher/i)).not.toBeInTheDocument();
  });

  it('leaves room under the content so the send bar never covers the last row', async () => {
    renderDetail();
    const tiles = await screen.findByTestId('club-tiles');
    // The sticky send bar follows the table; bottom padding keeps space for it.
    expect(tiles.closest('.pb-24')).not.toBeNull();
  });

  it('keeps tile values on one line and wraps the tiles instead', async () => {
    renderDetail();
    const value = await screen.findByText('2 · Obegränsat');
    // Requirement 22: the value never wraps ...
    expect(value.closest('[data-testid="stat-value"]')).toHaveClass('whitespace-nowrap');
    // ... a tile is never narrower than its value ...
    const tiles = screen.getAllByTestId('stat-tile');
    tiles.forEach((tile) => expect(tile).toHaveClass('min-w-fit'));
    // ... so the row of tiles wraps when they don't fit.
    expect(screen.getByTestId('club-tiles')).toHaveClass('flex', 'flex-wrap');
  });

  it('has exactly the tabs Lag and Personer, with Lag selected', async () => {
    renderDetail();
    const tabs = await screen.findByRole('radiogroup', { name: 'Flikar' });
    const radios = within(tabs).getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual(['Lag2', 'Personer4']);
    expect(radios[0]).toHaveAttribute('aria-checked', 'true');
  });

  it('shows the team cards on the Lag tab', async () => {
    renderDetail();
    expect(await screen.findByRole('button', { name: /^U16/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^U18/ })).toBeInTheDocument();
  });

  it('opens the tab named in the URL', async () => {
    renderDetail('/admin/clubs/c1?tab=people');
    const tabs = await screen.findByRole('radiogroup', { name: 'Flikar' });
    expect(within(tabs).getByRole('radio', { name: /Personer/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('opens the add drawer over the current tab and returns to it', async () => {
    const user = userEvent.setup();
    renderDetail('/admin/clubs/c1?tab=people');
    await user.click(await screen.findByRole('button', { name: 'Lägg till personer' }));
    const drawer = screen.getByRole('dialog', { name: 'Lägg till personer' });
    expect(within(screen.getByRole('radiogroup', { name: 'Flikar' })).getByRole('radio', { name: /Personer/ })).toHaveAttribute('aria-checked', 'true');

    await user.click(within(drawer).getByRole('button', { name: 'Stäng' }));
    expect(screen.queryByRole('dialog', { name: 'Lägg till personer' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('radiogroup', { name: 'Flikar' })).getByRole('radio', { name: /Personer/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('lists everyone on the Personer tab', async () => {
    renderDetail('/admin/clubs/c1?tab=people');
    expect(await screen.findByPlaceholderText('Sök personer...')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(5);
  });

  it('shows the send bar on any tab and jumps to rows that need action', async () => {
    mockListMembers.mockResolvedValue([member({ status: 'DRAFT', teamIDs: [], firstName: 'Player', lastName: 'Echo' }), member({ status: 'DRAFT', teamIDs: ['u16'] })]);
    const user = userEvent.setup();
    renderDetail();
    expect(await screen.findByText('2 utkast')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '1 behöver åtgärdas' }));

    expect(within(screen.getByRole('radiogroup', { name: 'Flikar' })).getByRole('radio', { name: /Personer/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Behöver åtgärdas' })).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('Player Echo')).toBeInTheDocument();
  });

  it('after an import closes the drawer and opens Personer filtered on Utkast with a banner', async () => {
    mockImport.mockResolvedValue({ status: 'ok', message: null, unknownTeams: null, createdTeams: null, memberIDs: null, importedCount: 42, needsActionCount: 3 });
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole('button', { name: 'Lägg till personer' }));
    const text = 'email;first_name;last_name;team\na@example.com;A;B;U18';
    const file = new File([text], 'lag.csv');
    Object.defineProperty(file, 'text', { value: async () => text });
    await user.upload(screen.getByTestId('club-import-input'), file);
    await user.click(await screen.findByRole('button', { name: 'Importera 1 rad' }));

    expect(await screen.findByText('42 rader importerade · 3 behöver åtgärdas')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Lägg till personer' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('radiogroup', { name: 'Flikar' })).getByRole('radio', { name: /Personer/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Utkast · 1' })).toHaveClass('bg-[#F24E1E]');
  });

  it('shows the import banner passed from a team page as counts only', async () => {
    renderDetail('/admin/clubs/c1?tab=people&status=DRAFT&imported=5&needsAction=2');
    expect(await screen.findByText('5 rader importerade · 2 behöver åtgärdas')).toBeInTheDocument();
  });

  it('says how many players did not get the team pass after a team was deleted', async () => {
    renderDetail('/admin/clubs/c1?deliveryFailed=2');
    expect(await screen.findByText('Laget är borttaget, men 2 spelare fick inte det nya lagets pass. Flytta dem till laget igen för att försöka på nytt.')).toBeInTheDocument();
  });

  it('never shows free text from the URL as a notice', async () => {
    renderDetail('/admin/clubs/c1?tab=people&notice=' + encodeURIComponent('Ring support på 0700'));
    await screen.findByPlaceholderText('Sök personer...');
    expect(screen.queryByText('Ring support på 0700')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
