import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ImportResult, Team } from './club-api';
import { ClubImportSection, applyDrawerTeams, importInChunks, importOutcomeFromParams, importOutcomeParams, importSummary } from './ClubImportSection';

const mockImport = vi.fn();

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  importDrafts: (...args: unknown[]) => mockImport(...args),
}));

const teams: Team[] = [
  { id: 'u16', clubID: 'c1', name: 'U16', createdAt: '' },
  { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
];

const okResult = (imported: number, needsAction = 0): ImportResult => ({
  status: 'ok',
  message: null,
  unknownTeams: null,
  createdTeams: null,
  memberIDs: null,
  importedCount: imported,
  needsActionCount: needsAction,
});

function csvFile(text: string, name = 'test-2027.csv'): File {
  const file = new File([text], name, { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: async () => text });
  return file;
}

const row = (i: number) => ({ email: `p${i}@example.com`, firstName: 'A', lastName: 'B', role: '', team: '' });

describe('applyDrawerTeams', () => {
  const t = [
    { id: 'u16', clubID: 'c1', name: 'U16', createdAt: '' },
    { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
  ];
  const r = (role: string, team = '') => ({ email: 'a@example.com', firstName: 'A', lastName: 'B', role, team }) as never;

  it('uses the one selected team as default for every row', () => {
    expect(applyDrawerTeams([r('player'), r('coach')], 'PLAYER', ['u16'], t)).toEqual({
      rows: [r('player'), r('coach')],
      defaultTeamIDs: ['u16'],
    });
  });

  it('with several teams gives them only to coach rows, so a player row gets Välj lag', () => {
    const result = applyDrawerTeams([r('player'), r('coach'), r(''), r('coach', 'Dam')], 'COACH', ['u16', 'u18'], t);
    expect(result.defaultTeamIDs).toEqual([]);
    expect(result.rows.map((x: { team: string }) => x.team)).toEqual(['', 'U16;U18', 'U16;U18', 'Dam']);
  });

  it('with several teams and Spelare as drawer role leaves rows without role empty', () => {
    const result = applyDrawerTeams([r(''), r('coach')], 'PLAYER', ['u16', 'u18'], t);
    expect(result.rows.map((x: { team: string }) => x.team)).toEqual(['', 'U16;U18']);
  });
});

describe('importInChunks', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends 300 rows per call and adds up the result', async () => {
    mockImport.mockImplementation(async ({ rows }: { rows: unknown[] }) => okResult(rows.length, 1));
    const rows = Array.from({ length: 650 }, (_, i) => row(i));
    const result = await importInChunks({ clubID: 'c1', rows, teams: [], defaultRole: 'PLAYER', defaultTeamIDs: ['u16'], createMissingTeams: true });

    expect(mockImport.mock.calls.map(([input]) => input.rows.length)).toEqual([300, 300, 50]);
    expect(mockImport.mock.calls.every(([input]) => input.createMissingTeams === true && input.defaultTeamIDs[0] === 'u16')).toBe(true);
    expect(result).toEqual({ imported: 650, needsAction: 3, error: null });
  });

  it('creates at most 50 new teams per call', async () => {
    mockImport.mockImplementation(async ({ rows }: { rows: unknown[] }) => okResult(rows.length));
    // 120 rows, each with its own new team, plus a known team on every row.
    const rows = Array.from({ length: 120 }, (_, i) => ({ ...row(i), team: `Nytt ${i};U16` }));
    const known = [{ id: 'u16', clubID: 'c1', name: 'U16', createdAt: '' }];
    const result = await importInChunks({ clubID: 'c1', rows, teams: known, defaultRole: 'PLAYER', defaultTeamIDs: [], createMissingTeams: true });
    expect(mockImport.mock.calls.map(([input]) => input.rows.length)).toEqual([50, 50, 20]);
    expect(result.imported).toBe(120);
  });

  it('counts a new team only in the first call that creates it', async () => {
    mockImport.mockImplementation(async ({ rows }: { rows: unknown[] }) => okResult(rows.length));
    const rows = Array.from({ length: 400 }, (_, i) => ({ ...row(i), team: 'Nytt lag' }));
    await importInChunks({ clubID: 'c1', rows, teams: [], defaultRole: 'PLAYER', defaultTeamIDs: [], createMissingTeams: true });
    expect(mockImport.mock.calls.map(([input]) => input.rows.length)).toEqual([300, 100]);
  });

  it('stops at the first chunk that fails', async () => {
    mockImport.mockResolvedValueOnce(okResult(300)).mockResolvedValueOnce({ ...okResult(0), status: 'error', message: 'UNKNOWN_TEAMS', unknownTeams: ['U14'] });
    const rows = Array.from({ length: 650 }, (_, i) => row(i));
    const result = await importInChunks({ clubID: 'c1', rows, teams: [], defaultRole: 'PLAYER', defaultTeamIDs: [], createMissingTeams: false });
    expect(mockImport).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ imported: 300, needsAction: 0, error: 'UNKNOWN_TEAMS' });
  });

  it('round-trips an outcome through the URL and rejects anything else', () => {
    const outcome = { imported: 42, needsAction: 3, error: 'UNKNOWN_TEAMS' };
    expect(importOutcomeFromParams(new URLSearchParams(importOutcomeParams(outcome)))).toEqual(outcome);
    expect(importOutcomeFromParams(new URLSearchParams('imported=abc'))).toBeNull();
    expect(importOutcomeFromParams(new URLSearchParams('imported=1&importError=Ring oss'))).toEqual({ imported: 1, needsAction: 0, error: null });
  });

  it('writes the banner text', () => {
    expect(importSummary({ imported: 42, needsAction: 3, error: null })).toBe('42 rader importerade · 3 behöver åtgärdas');
    expect(importSummary({ imported: 1, needsAction: 0, error: null })).toBe('1 rad importerad');
  });
});

describe('ClubImportSection', () => {
  beforeEach(() => vi.clearAllMocks());

  function renderSection() {
    const onImported = vi.fn();
    render(<ClubImportSection clubId="c1" clubName="Test Basketklubb" teams={teams} role="PLAYER" teamIds={['u16']} onImported={onImported} />);
    return onImported;
  }

  it('imports a file whose teams all exist', async () => {
    mockImport.mockResolvedValue(okResult(2, 1));
    const user = userEvent.setup();
    const onImported = renderSection();
    await user.upload(screen.getByTestId('club-import-input'), csvFile('email;first_name;last_name;team\na@example.com;A;B;u18\nb@example.com;C;D;'));
    await user.click(await screen.findByRole('button', { name: 'Importera 2 rader' }));

    await waitFor(() =>
      expect(mockImport).toHaveBeenCalledWith({
        clubID: 'c1',
        rows: [
          { email: 'a@example.com', firstName: 'A', lastName: 'B', role: '', team: 'u18' },
          { email: 'b@example.com', firstName: 'C', lastName: 'D', role: '', team: '' },
        ],
        defaultRole: 'PLAYER',
        defaultTeamIDs: ['u16'],
        createMissingTeams: false,
      }),
    );
    expect(onImported).toHaveBeenCalledWith({ imported: 2, needsAction: 1, error: null });
  });

  it('asks before creating unknown teams and imports nothing on cancel', async () => {
    const user = userEvent.setup();
    const onImported = renderSection();
    await user.upload(screen.getByTestId('club-import-input'), csvFile('email;first_name;last_name;team\na@example.com;A;B;Dam B\nb@example.com;C;D;u14;\nc@example.com;E;F;DAM B'));
    await user.click(await screen.findByRole('button', { name: 'Importera 3 rader' }));

    const dialog = screen.getByRole('dialog', { name: '2 lag finns inte' });
    expect(within(dialog).getByText('Filen test-2027.csv innehåller 2 lag som inte finns: Dam B, u14. Skapa dem?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Avbryt' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockImport).not.toHaveBeenCalled();
    expect(onImported).not.toHaveBeenCalled();
  });

  it('creates the unknown teams and imports when confirmed', async () => {
    mockImport.mockResolvedValue(okResult(1));
    const user = userEvent.setup();
    renderSection();
    await user.upload(screen.getByTestId('club-import-input'), csvFile('email;first_name;last_name;team\na@example.com;A;B;U14'));
    await user.click(await screen.findByRole('button', { name: 'Importera 1 rad' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Skapa lag och importera' }));
    await waitFor(() => expect(mockImport).toHaveBeenCalledWith(expect.objectContaining({ createMissingTeams: true })));
  });

  it('shows a parse error for a file without the required columns', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.upload(screen.getByTestId('club-import-input'), csvFile('email;role\na@example.com;coach'));
    expect(await screen.findByText(/saknar kolumnerna/)).toBeInTheDocument();
  });

  it('shows an error on the file card when the file cannot be read', async () => {
    const user = userEvent.setup();
    renderSection();
    const file = new File(['not a workbook'], 'trasig.xlsx');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => { throw new Error('corrupt'); } });
    await user.upload(screen.getByTestId('club-import-input'), file);
    expect(await screen.findByText('Filen kunde inte läsas. Kontrollera att det är en CSV- eller Excel-fil.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importera/ })).not.toBeInTheDocument();
  });

  it('rejects a file larger than 2 MB without reading it', async () => {
    const user = userEvent.setup();
    renderSection();
    const file = csvFile('email;first_name;last_name\na@example.com;A;B');
    Object.defineProperty(file, 'size', { value: 2 * 1024 * 1024 + 1 });
    await user.upload(screen.getByTestId('club-import-input'), file);
    expect(await screen.findByText('Filen är för stor. Max 2 MB.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importera/ })).not.toBeInTheDocument();
  });

  it('rejects a file with more than 2000 rows', async () => {
    const user = userEvent.setup();
    renderSection();
    const lines = Array.from({ length: 2001 }, (_, i) => `p${i}@example.com;A;B`);
    await user.upload(screen.getByTestId('club-import-input'), csvFile(['email;first_name;last_name', ...lines].join('\n')));
    expect(await screen.findByText('Filen har 2001 rader. Max 2000 rader per import.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importera/ })).not.toBeInTheDocument();
  });

  it('rejects a row with more than 10 teams before importing', async () => {
    const user = userEvent.setup();
    renderSection();
    const eleven = Array.from({ length: 11 }, (_, i) => `L${i}`).join('|');
    await user.upload(screen.getByTestId('club-import-input'), csvFile(`email;first_name;last_name;team\na@example.com;A;B;${eleven}`));
    await user.click(await screen.findByRole('button', { name: 'Importera 1 rad' }));
    expect(screen.getByText('Rad 2 har 11 lag. Högst 10 lag per rad. Rätta filen och välj den igen.')).toBeInTheDocument();
    expect(mockImport).not.toHaveBeenCalled();
  });

  it('names the teams that are too long instead of offering to create them', async () => {
    const user = userEvent.setup();
    renderSection();
    const long = 'Ett lagnamn som är alldeles för långt';
    await user.upload(screen.getByTestId('club-import-input'), csvFile(`email;first_name;last_name;team\na@example.com;A;B;${long}\nb@example.com;C;D;Ny`));
    await user.click(await screen.findByRole('button', { name: 'Importera 2 rader' }));
    expect(screen.getByText(`Lagnamn får vara högst 30 tecken: ${long}. Rätta filen och välj den igen.`)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockImport).not.toHaveBeenCalled();
  });
});
