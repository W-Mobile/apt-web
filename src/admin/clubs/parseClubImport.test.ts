import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseClubFile, parseClubRows, TEMPLATE_HEADER } from './parseClubImport';

describe('parseClubRows', () => {
  it('reads the template columns with role and team', () => {
    expect(TEMPLATE_HEADER).toEqual(['first_name', 'last_name', 'email', 'role', 'team']);
    const result = parseClubRows([
      TEMPLATE_HEADER,
      ['Ida', 'Persson', 'Ida.Persson@Outlook.com', 'coach', 'U16; U18'],
      ['Melvin', 'Sjöberg', 'melvin@x.se', 'player', 'U16'],
      ['Omar', 'Haddad', 'omar.haddad@outlook', '', ''],
    ]);
    expect(result.error).toBeUndefined();
    expect(result.rows).toEqual([
      { email: 'ida.persson@outlook.com', firstName: 'Ida', lastName: 'Persson', role: 'coach', team: 'U16; U18' },
      { email: 'melvin@x.se', firstName: 'Melvin', lastName: 'Sjöberg', role: 'player', team: 'U16' },
      // Invalid rows are kept — they are fixed in Personer.
      { email: 'omar.haddad@outlook', firstName: 'Omar', lastName: 'Haddad', role: '', team: '' },
    ]);
  });

  it('accepts Swedish headers and role values', () => {
    const result = parseClubRows([
      ['E-post', 'Förnamn', 'Efternamn', 'Roll', 'Lag'],
      ['a@x.se', 'Anna', 'Andersson', 'Tränare', 'Herr A'],
      ['b@x.se', 'Bo', 'Ek', 'Spelare', ''],
    ]);
    expect(result.rows.map((r) => [r.role, r.team])).toEqual([
      ['coach', 'Herr A'],
      ['player', ''],
    ]);
  });

  it('counts unknown role values and leaves them to the drawer role', () => {
    const result = parseClubRows([['email', 'first_name', 'last_name', 'role'], ['a@x.se', 'A', 'B', 'målvakt']]);
    expect(result.unknownRoles).toBe(1);
    expect(result.rows[0].role).toBe('');
  });

  it('ignores the removed coach_email column and skips blank rows', () => {
    const result = parseClubRows([
      ['first_name', 'last_name', 'email', 'coach_email'],
      ['A', 'B', 'a@x.se', 'coach@x.se'],
      ['', '', '', ''],
    ]);
    expect(result.rows).toEqual([{ email: 'a@x.se', firstName: 'A', lastName: 'B', role: '', team: '' }]);
  });

  it('reports missing required columns', () => {
    expect(parseClubRows([['email', 'role']]).error).toMatch(/saknar kolumnerna/);
    expect(parseClubRows([]).error).toBe('Filen är tom.');
  });
});

describe('parseClubFile', () => {
  it('parses an Excel file', async () => {
    const sheet = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADER, ['Sara', 'Lind', 'sara@x.se', 'coach', 'U16']]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Klubb');
    const data = XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const file = new File([data], 'klubb.xlsx');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => data });

    const result = await parseClubFile(file);
    expect(result.rows).toEqual([{ email: 'sara@x.se', firstName: 'Sara', lastName: 'Lind', role: 'coach', team: 'U16' }]);
  });

  it('parses a semicolon CSV file', async () => {
    const text = 'email;first_name;last_name;team\nb@x.se;Bo;Ek;U18';
    const file = new File([text], 'klubb.csv');
    Object.defineProperty(file, 'text', { value: async () => text });
    const result = await parseClubFile(file);
    expect(result.rows[0]).toMatchObject({ email: 'b@x.se', team: 'U18' });
  });
});
