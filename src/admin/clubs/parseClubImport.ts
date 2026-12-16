import { EMAIL_ALIASES, findColumn, readCsvRows, readXlsxRows } from '../csv/csv-utils';
import { FIRST_NAME_ALIASES, LAST_NAME_ALIASES } from '../users/parseSubscriberCsv';
import type { ImportRowInput } from './club-api';
import { splitTeamCell } from './team-utils';

// Excel/CSV import for the Lägg till personer drawer (teams spec §3.6). Rows
// with problems are NOT dropped: every row lands as a draft and is validated in
// Personer. The backend (adminImportClubDrafts) resolves role and team names.

export type ImportedRow = ImportRowInput;

export interface ParsedClubImport {
  rows: ImportedRow[];
  /** Rows whose role value wasn't recognised (the drawer's role is used). */
  unknownRoles: number;
  error?: string;
}

const ROLE_ALIASES = new Set(['role', 'roll']);
const TEAM_ALIASES = new Set(['team', 'teams', 'lag']);

const COACH_VALUES = new Set(['coach', 'klubbcoach', 'club coach', 'tränare', 'tranare']);
const PLAYER_VALUES = new Set(['player', 'spelare']);

export const TEMPLATE_HEADER = ['first_name', 'last_name', 'email', 'role', 'team'];

export function parseClubRows(rows: string[][]): ParsedClubImport {
  if (rows.length === 0) return { rows: [], unknownRoles: 0, error: 'Filen är tom.' };

  const header = rows[0];
  const emailIdx = findColumn(header, EMAIL_ALIASES);
  const firstIdx = findColumn(header, FIRST_NAME_ALIASES);
  const lastIdx = findColumn(header, LAST_NAME_ALIASES);
  const roleIdx = findColumn(header, ROLE_ALIASES);
  const teamIdx = findColumn(header, TEAM_ALIASES);

  if (emailIdx === -1 || firstIdx === -1 || lastIdx === -1) {
    return {
      rows: [],
      unknownRoles: 0,
      error: 'Filen saknar kolumnerna first_name, last_name och/eller email (eller Förnamn, Efternamn, E-post).',
    };
  }

  const parsed: ImportedRow[] = [];
  let unknownRoles = 0;
  for (let i = 1; i < rows.length; i += 1) {
    const cells = rows[i];
    const cell = (idx: number) => (idx === -1 ? '' : String(cells[idx] ?? '').trim());
    if (![emailIdx, firstIdx, lastIdx].some((idx) => cell(idx))) continue;

    const roleValue = cell(roleIdx).toLowerCase();
    let role = '';
    if (COACH_VALUES.has(roleValue)) role = 'coach';
    else if (PLAYER_VALUES.has(roleValue)) role = 'player';
    else if (roleValue) unknownRoles += 1;

    parsed.push({
      email: cell(emailIdx).toLowerCase(),
      firstName: cell(firstIdx),
      lastName: cell(lastIdx),
      role,
      // Normalised to the ;-separated form the backend expects.
      team: splitTeamCell(cell(teamIdx)).join(';'),
    });
  }
  return { rows: parsed, unknownRoles };
}

export async function parseClubFile(file: File): Promise<ParsedClubImport> {
  const isExcel = /\.xlsx?$/i.test(file.name);
  const rows = isExcel ? await readXlsxRows(await file.arrayBuffer()) : readCsvRows(await file.text());
  return parseClubRows(rows);
}

/** Downloads an Excel template with the expected columns and example rows. */
export async function downloadClubTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const sheet = XLSX.utils.aoa_to_sheet([
    TEMPLATE_HEADER,
    ['Sara', 'Lind', 'sara.lind@klubben.se', 'coach', 'U16;U18'],
    ['Elin', 'Johansson', 'elin.johansson@exempel.se', 'player', 'U16'],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Klubb');
  XLSX.writeFile(book, 'klubb-mall.xlsx');
}
