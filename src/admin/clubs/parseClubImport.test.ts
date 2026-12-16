import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseClubFile, parseClubRows, TEMPLATE_HEADER } from './parseClubImport';

describe('parseClubRows', () => {
  it('reads the template columns with role and team', () => {
    expect(TEMPLATE_HEADER).toEqual(['first_name', 'last_name', 'email', 'role', 'team']);
    const result = parseClubRows([
      TEMPLATE_HEADER,
      ['Coach', 'Four', 'Coach.Four@Example.com', 'coach', 'U16; U18'],
      ['Player', 'Delta', 'playerd@example.com', 'player', 'U16'],
      ['Player', 'Bravo', 'playerb@example', '', ''],
    ]);
    expect(result.error).toBeUndefined();
    expect(result.rows).toEqual([
      { email: 'coach.four@example.com', firstName: 'Coach', lastName: 'Four', role: 'coach', team: 'U16;U18' },
      { email: 'playerd@example.com', firstName: 'Player', lastName: 'Delta', role: 'player', team: 'U16' },
      // Invalid rows are kept — they are fixed in Personer.
      { email: 'playerb@example', firstName: 'Player', lastName: 'Bravo', role: '', team: '' },
    ]);
  });

  it('accepts Swedish headers and role values', () => {
    const result = parseClubRows([
      ['E-post', 'Förnamn', 'Efternamn', 'Roll', 'Lag'],
      ['a@example.com', 'Anna', 'Andersson', 'Tränare', 'Herr A'],
      ['b@example.com', 'Bo', 'Ek', 'Spelare', ''],
    ]);
    expect(result.rows.map((r) => [r.role, r.team])).toEqual([
      ['coach', 'Herr A'],
      ['player', ''],
    ]);
  });

  it('counts unknown role values and leaves them to the drawer role', () => {
    const result = parseClubRows([['email', 'first_name', 'last_name', 'role'], ['a@example.com', 'A', 'B', 'målvakt']]);
    expect(result.unknownRoles).toBe(1);
    expect(result.rows[0].role).toBe('');
  });

  it('ignores the removed coach_email column and skips blank rows', () => {
    const result = parseClubRows([
      ['first_name', 'last_name', 'email', 'coach_email'],
      ['A', 'B', 'a@example.com', 'coach@example.com'],
      ['', '', '', ''],
    ]);
    expect(result.rows).toEqual([{ email: 'a@example.com', firstName: 'A', lastName: 'B', role: '', team: '' }]);
  });

  it('reports missing required columns', () => {
    expect(parseClubRows([['email', 'role']]).error).toMatch(/saknar kolumnerna/);
    expect(parseClubRows([]).error).toBe('Filen är tom.');
  });
});

describe('parseClubFile', () => {
  it('parses an Excel file', async () => {
    const sheet = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADER, ['Coach', 'Three', 'coach3@example.com', 'coach', 'U16']]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Klubb');
    const data = XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const file = new File([data], 'klubb.xlsx');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => data });

    const result = await parseClubFile(file);
    expect(result.rows).toEqual([{ email: 'coach3@example.com', firstName: 'Coach', lastName: 'Three', role: 'coach', team: 'U16' }]);
  });

  it('accepts | or , between teams in a semicolon CSV and sends them ;-separated', async () => {
    const text = 'email;first_name;last_name;role;team\na@example.com;A;B;coach;U16|U18\nb@example.com;C;D;coach;U16, Dam\nc@example.com;E;F;coach;"U16;U18"';
    const file = new File([text], 'klubb.csv');
    Object.defineProperty(file, 'text', { value: async () => text });
    const result = await parseClubFile(file);
    expect(result.rows.map((r) => r.team)).toEqual(['U16;U18', 'U16;Dam', 'U16;U18']);
  });

  it('parses a semicolon CSV file', async () => {
    const text = 'email;first_name;last_name;team\nb@example.com;Bo;Ek;U18';
    const file = new File([text], 'klubb.csv');
    Object.defineProperty(file, 'text', { value: async () => text });
    const result = await parseClubFile(file);
    expect(result.rows[0]).toMatchObject({ email: 'b@example.com', team: 'U18' });
  });
});
