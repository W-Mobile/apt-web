import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, X } from 'lucide-react';
import { ClubRole, IMPORT_BATCH_SIZE, ImportRowInput, Team, importDrafts } from './club-api';
import { Modal, primaryButton, secondaryButton } from './club-ui';
import { resultMessage } from './club-utils';
import { downloadClubTemplate, parseClubFile, type ParsedClubImport } from './parseClubImport';
import { TEAM_NAME_MAX, splitTeamCell, teamNameKey, unknownTeamNames } from './team-utils';
import { cancelButton } from './TeamNameModal';

/** Limits for one import (security review): file size and total rows. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;

export interface ImportOutcome {
  imported: number;
  needsAction: number;
  /** Error code from the chunk that failed (earlier chunks are imported). */
  error: string | null;
}

/**
 * The drawer's team choice for rows without a team. One team: sent as
 * defaultTeamIDs for every row. Several teams (only possible for coaches): a
 * player can't have several, so they are written into the team cell of coach
 * rows only and player rows stay without team (Välj lag. in Personer).
 */
export function applyDrawerTeams(
  rows: ImportRowInput[],
  defaultRole: ClubRole,
  teamIds: string[],
  teams: Team[],
): { rows: ImportRowInput[]; defaultTeamIDs: string[] } {
  if (teamIds.length <= 1) return { rows, defaultTeamIDs: teamIds };
  const names = teamIds
    .map((id) => teams.find((t) => t.id === id)?.name)
    .filter((n): n is string => Boolean(n))
    .join(';');
  return {
    defaultTeamIDs: [],
    rows: rows.map((row) => {
      const isCoach = row.role === 'coach' || (row.role === '' && defaultRole === 'COACH');
      return isCoach && !row.team.trim() ? { ...row, team: names } : row;
    }),
  };
}

/** Contract v0.4 limits for TOO_MANY_TEAMS. */
export const MAX_TEAMS_PER_ROW = 10;
export const MAX_NEW_TEAMS_PER_CALL = 50;

/**
 * Splits rows into calls of at most IMPORT_BATCH_SIZE rows that each create at
 * most MAX_NEW_TEAMS_PER_CALL new teams. A new team counts only in the first
 * call that names it: later calls find it already created.
 */
export function planImportChunks(rows: ImportRowInput[], teams: Team[]): ImportRowInput[][] {
  const known = new Set(teams.map((t) => teamNameKey(t.name)));
  const chunks: ImportRowInput[][] = [];
  let current: ImportRowInput[] = [];
  let newInCurrent = 0;
  for (const row of rows) {
    const fresh = [...new Set(splitTeamCell(row.team).map(teamNameKey))].filter((k) => !known.has(k));
    if (current.length && (current.length >= IMPORT_BATCH_SIZE || newInCurrent + fresh.length > MAX_NEW_TEAMS_PER_CALL)) {
      chunks.push(current);
      current = [];
      newInCurrent = 0;
    }
    current.push(row);
    newInCurrent += fresh.length;
    fresh.forEach((k) => known.add(k));
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/** Calls adminImportClubDrafts chunk by chunk (planImportChunks) and adds up the result. */
export async function importInChunks(input: {
  clubID: string;
  rows: ImportRowInput[];
  teams: Team[];
  defaultRole: ClubRole;
  defaultTeamIDs: string[];
  createMissingTeams: boolean;
}): Promise<ImportOutcome> {
  const outcome: ImportOutcome = { imported: 0, needsAction: 0, error: null };
  const { teams, ...request } = input;
  for (const rows of planImportChunks(input.rows, teams)) {
    try {
      const res = await importDrafts({ ...request, rows });
      if (res.status === 'error') {
        outcome.error = res.message ?? 'Okänt fel';
        break;
      }
      outcome.imported += res.importedCount ?? 0;
      outcome.needsAction += res.needsActionCount ?? 0;
    } catch (err) {
      outcome.error = err instanceof Error ? err.message : 'Okänt fel';
      break;
    }
  }
  return outcome;
}

/** "42 rader importerade · 3 behöver åtgärdas" (teams spec §3.6). */
export function importSummary(outcome: ImportOutcome): string {
  const parts = [outcome.imported === 1 ? '1 rad importerad' : `${outcome.imported} rader importerade`];
  if (outcome.needsAction) parts.push(`${outcome.needsAction} behöver åtgärdas`);
  if (outcome.error) parts.push(`importen avbröts: ${resultMessage(outcome.error)}`);
  return parts.join(' · ');
}

/** Query string for handing an import result to the club page (numbers and a code only). */
export function importOutcomeParams(outcome: ImportOutcome): string {
  const params = new URLSearchParams({ imported: String(outcome.imported), needsAction: String(outcome.needsAction) });
  if (outcome.error) params.set('importError', outcome.error);
  return params.toString();
}

/**
 * Reads an import result from the URL. Only digits and an UPPER_CASE error
 * code are accepted, so no free text from a link is ever shown as a notice.
 */
export function importOutcomeFromParams(params: URLSearchParams): ImportOutcome | null {
  const imported = params.get('imported');
  if (imported === null || !/^\d{1,6}$/.test(imported)) return null;
  const needsAction = params.get('needsAction') ?? '0';
  const error = params.get('importError');
  return {
    imported: Number(imported),
    needsAction: /^\d{1,6}$/.test(needsAction) ? Number(needsAction) : 0,
    error: error && /^[A-Z_]{1,40}$/.test(error) ? error : null,
  };
}

interface ClubImportSectionProps {
  clubId: string;
  clubName: string;
  teams: Team[];
  /** The drawer's role and team: used for rows without role/team. */
  role: ClubRole;
  teamIds: string[];
  onImported: (outcome: ImportOutcome) => void;
}

/**
 * Importera CSV/Excel in the add drawer. Unknown team names are checked over
 * every row before the first call, so Avbryt really imports nothing (teams
 * contract §3.2).
 */
export function ClubImportSection({ clubId, clubName, teams, role, teamIds, onImported }: ClubImportSectionProps) {
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedClubImport | null>(null);
  const [unknown, setUnknown] = useState<string[] | null>(null);
  const [importing, setImporting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(f: File) {
    setFile(f);
    setParsed(null);
    if (f.size > MAX_IMPORT_BYTES) {
      setParsed({ rows: [], unknownRoles: 0, error: 'Filen är för stor. Max 2 MB.' });
      return;
    }
    try {
      const result = await parseClubFile(f);
      if (result.rows.length > MAX_IMPORT_ROWS) {
        setParsed({ rows: [], unknownRoles: 0, error: `Filen har ${result.rows.length} rader. Max ${MAX_IMPORT_ROWS} rader per import.` });
        return;
      }
      setParsed(result);
    } catch {
      setParsed({ rows: [], unknownRoles: 0, error: 'Filen kunde inte läsas. Kontrollera att det är en CSV- eller Excel-fil.' });
    }
  }

  function clear() {
    setFile(null);
    setParsed(null);
  }

  async function runImport(createMissingTeams: boolean) {
    if (!parsed?.rows.length) return;
    setUnknown(null);
    setImporting(true);
    const { rows, defaultTeamIDs } = applyDrawerTeams(parsed.rows, role, teamIds, teams);
    const outcome = await importInChunks({ clubID: clubId, rows, teams, defaultRole: role, defaultTeamIDs, createMissingTeams });
    setImporting(false);
    clear();
    onImported(outcome);
  }

  function handleImport() {
    if (!parsed?.rows.length) return;
    const crowded = parsed.rows.findIndex((r) => splitTeamCell(r.team).length > MAX_TEAMS_PER_ROW);
    if (crowded >= 0) {
      const n = splitTeamCell(parsed.rows[crowded].team).length;
      // +2: the header is row 1 in the file.
      setParsed({ ...parsed, rows: [], error: `Rad ${crowded + 2} har ${n} lag. Högst ${MAX_TEAMS_PER_ROW} lag per rad. Rätta filen och välj den igen.` });
      return;
    }
    const names = unknownTeamNames(
      parsed.rows.map((r) => r.team),
      teams,
    );
    // The backend rejects the whole import (TEAM_NAME_TOO_LONG) for these.
    const tooLong = names.filter((n) => n.trim().length > TEAM_NAME_MAX);
    if (tooLong.length) {
      setParsed({ ...parsed, rows: [], error: `Lagnamn får vara högst ${TEAM_NAME_MAX} tecken: ${tooLong.join(', ')}. Rätta filen och välj den igen.` });
    } else if (names.length) setUnknown(names);
    else void runImport(false);
  }

  const count = parsed?.rows.length ?? 0;
  return (
    <div className="space-y-3 border-t border-stone-800 pt-4">
      <p className="text-sm font-medium text-white">Importera CSV/Excel</p>
      {file ? (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-stone-700 p-3">
          <FileSpreadsheet className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-white truncate">{file.name}</p>
            <p className={`text-xs ${parsed?.error ? 'text-red-400' : 'text-stone-500'}`}>{parsed?.error ?? `${count} rader`}</p>
          </div>
          <button type="button" aria-label="Ta bort fil" onClick={clear} className="text-stone-500 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => inputRef.current?.click()} className={`${secondaryButton} w-full`}>
          Välj fil
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.txt,.xlsx,.xls"
        className="hidden"
        data-testid="club-import-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = '';
        }}
      />
      <p className="text-xs text-stone-500">
        Kolumner: first_name, last_name, email, role, team. Tränare kan ha flera lag separerade med ; (U16;U18). Rader utan roll
        eller lag får det som är valt ovan.
      </p>
      <button type="button" onClick={() => void downloadClubTemplate()} className="inline-flex items-center gap-1.5 text-xs text-[#F24E1E] hover:text-[#ff6a3d]">
        <Download className="w-3.5 h-3.5" />Ladda ner mall
      </button>
      {parsed && !parsed.error && count > 0 && (
        <button type="button" onClick={handleImport} disabled={importing} className={`${primaryButton} w-full`}>
          {importing ? 'Importerar…' : `Importera ${count} ${count === 1 ? 'rad' : 'rader'}`}
        </button>
      )}

      {unknown && (
        <Modal
          title={`${unknown.length} lag finns inte`}
          onClose={() => setUnknown(null)}
          footer={
            <>
              <button type="button" onClick={() => setUnknown(null)} className={cancelButton}>Avbryt</button>
              <button type="button" onClick={() => void runImport(true)} className={primaryButton}>Skapa lag och importera</button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-stone-300">
              Filen {file?.name} innehåller {unknown.length} lag som inte finns: {unknown.join(', ')}. Skapa dem?
            </p>
            <p className="text-xs text-stone-500">
              Lagen skapas i {clubName}. Skapa dem och importera, eller avbryt och rätta filen. Lagnamn jämförs utan hänsyn till
              stora och små bokstäver.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
