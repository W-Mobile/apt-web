import type { Club, ClubMember, DraftCheck, DraftCheckCode, MemberResult, Team } from './club-api';
import { SEND_BATCH_SIZE } from './club-api';

// Pure helpers for the Clubs admin. Mirrors the backend rules in
// apt-backend/amplify/functions/common/club/club-logic.ts so the draft list
// can show feedback immediately; the backend re-validates before sending.

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isActive(m: Pick<ClubMember, 'status'>): boolean {
  return m.status === 'INVITED' || m.status === 'JOINED';
}

export function fullName(m: Pick<ClubMember, 'firstName' | 'lastName'>): string {
  return `${m.firstName} ${m.lastName}`.trim();
}

export function initials(m: Pick<ClubMember, 'firstName' | 'lastName'>): string {
  return `${m.firstName.charAt(0)}${m.lastName.charAt(0)}`.toUpperCase() || '?';
}

/* -------------------------------- Licences -------------------------------- */

/** Licences used: players with status Invited or Joined. Coaches never count. */
export function countLicenses(members: ClubMember[]): number {
  return members.filter((m) => m.role === 'PLAYER' && isActive(m)).length;
}

export function countDraftPlayers(members: ClubMember[]): number {
  return members.filter((m) => m.role === 'PLAYER' && m.status === 'DRAFT').length;
}

export function isOverLimit(club: Pick<Club, 'licenseLimit'>, used: number): boolean {
  return club.licenseLimit !== null && used > club.licenseLimit;
}

/** "32 / 50" or "74 · Obegränsat" (spec §2.2). */
export function licenseLabel(club: Pick<Club, 'licenseLimit'>, used: number): string {
  return club.licenseLimit === null ? `${used} · Obegränsat` : `${used} / ${club.licenseLimit}`;
}

/** A club whose end date has passed (spec §2.1). `today` is YYYY-MM-DD. */
export function isExpired(club: Pick<Club, 'endDate'>, today: string = todayIso()): boolean {
  return club.endDate < today;
}

export function todayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/* ---------------------------- Draft validation ---------------------------- */

/**
 * Checks that need no server data: required fields, email format, duplicates
 * in the draft list (flagged on every row after the first), and teams: a
 * player needs exactly one team, every team must exist in the club (teams
 * contract §3.3). "Already in this club", "belongs to another club" and
 * "existing account" come from the backend (validateDrafts).
 */
export function localDraftChecks(members: ClubMember[], teams: Pick<Team, 'id'>[]): DraftCheck[] {
  const teamIds = new Set(teams.map((t) => t.id));
  const checks: DraftCheck[] = [];
  const add = (memberID: string, code: DraftCheckCode, field: string | null) =>
    checks.push({ memberID, code, severity: 'error', field });

  const drafts = members
    .filter((m) => m.status === 'DRAFT')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const firstByEmail = new Map<string, string>();
  for (const d of drafts) {
    const email = normalizeEmail(d.email);
    if (email && !firstByEmail.has(email)) firstByEmail.set(email, d.id);
  }

  for (const d of drafts) {
    const email = normalizeEmail(d.email);
    if (!d.firstName.trim()) add(d.id, 'REQUIRED', 'firstName');
    if (!d.lastName.trim()) add(d.id, 'REQUIRED', 'lastName');
    if (!email) add(d.id, 'REQUIRED', 'email');
    else if (!isValidEmail(email)) add(d.id, 'INVALID_EMAIL', 'email');
    else if (firstByEmail.get(email) !== d.id) add(d.id, 'DUPLICATE_IN_LIST', 'email');

    const ids = (d.teamIDs ?? []).filter(Boolean);
    if (d.role === 'PLAYER' && ids.length === 0) add(d.id, 'TEAM_REQUIRED', 'team');
    else if (d.role === 'PLAYER' && ids.length > 1) add(d.id, 'PLAYER_MULTIPLE_TEAMS', 'team');
    else if (ids.some((id) => !teamIds.has(id))) add(d.id, 'TEAM_NOT_FOUND', 'team');
  }
  return checks;
}

/**
 * Local checks plus the server's. Server checks for rows that changed since
 * the last server run are dropped (`staleIds`) until it has run again.
 */
export function mergeChecks(local: DraftCheck[], server: DraftCheck[], staleIds: Set<string> = new Set()): DraftCheck[] {
  const merged = [...local];
  const seen = new Set(local.map((c) => `${c.memberID}:${c.code}`));
  for (const c of server) {
    if (staleIds.has(c.memberID)) continue;
    const key = `${c.memberID}:${c.code}`;
    if (!seen.has(key)) {
      merged.push(c);
      seen.add(key);
    }
  }
  return merged;
}

export function checksByMember(checks: DraftCheck[]): Map<string, DraftCheck[]> {
  const map = new Map<string, DraftCheck[]>();
  for (const c of checks) map.set(c.memberID, [...(map.get(c.memberID) ?? []), c]);
  return map;
}

export function hasErrors(checks: DraftCheck[] | undefined): boolean {
  return !!checks?.some((c) => c.severity === 'error');
}

const CHECK_LABELS: Record<DraftCheckCode, string> = {
  REQUIRED: 'Obligatoriskt fält saknas',
  INVALID_EMAIL: 'Ogiltig e-post',
  DUPLICATE_IN_LIST: 'Dubblett i listan',
  ALREADY_IN_CLUB: 'Redan i klubben',
  BELONGS_TO_OTHER_CLUB: 'Tillhör en annan klubb',
  // Players with an account get an invitation in the app and join when they
  // accept; coaches are added straight away. Neither gets a new password.
  EXISTING_ACCOUNT: 'Befintligt konto – inget nytt lösenord',
  TEAM_REQUIRED: 'Välj lag.',
  TEAM_NOT_FOUND: 'Laget finns inte i klubben',
  PLAYER_MULTIPLE_TEAMS: 'En spelare kan bara vara i ett lag',
  COACH_REQUIRED: 'Välj klubbcoach',
  COACH_NOT_FOUND: 'Klubbcoachen finns inte i klubben',
};

export function checkLabel(code: string): string {
  return CHECK_LABELS[code as DraftCheckCode] ?? code;
}

/* --------------------------------- Sending -------------------------------- */

export interface SendPlan {
  coaches: ClubMember[];
  players: ClubMember[];
}

/**
 * What "Skicka inbjudningar" will send: the chosen drafts without errors
 * (selected rows, or every draft when nothing is selected). There is no
 * coaches-first rule any more: players depend on a team, not a coach.
 */
export function planSend(members: ClubMember[], checks: DraftCheck[], selectedIds: Set<string>): SendPlan {
  const byMember = checksByMember(checks);
  const chosen = members.filter(
    (m) => m.status === 'DRAFT' && (selectedIds.size === 0 || selectedIds.has(m.id)) && !hasErrors(byMember.get(m.id)),
  );
  return { coaches: chosen.filter((m) => m.role === 'COACH'), players: chosen.filter((m) => m.role === 'PLAYER') };
}

export interface TeamSendGroup {
  /** null = coaches without a team. */
  teamId: string | null;
  name: string;
  coaches: number;
  players: number;
  /** Players will be in the team but no coach will see them (warning only). */
  missingCoach: boolean;
}

/** The send confirmation grouped per team, in team order (teams spec §3.8). */
export function groupSendByTeam(plan: SendPlan, members: ClubMember[], teams: Pick<Team, 'id' | 'name'>[]): TeamSendGroup[] {
  const groups: TeamSendGroup[] = [];
  const ids = (m: ClubMember) => (m.teamIDs ?? []).filter(Boolean);
  for (const team of teams) {
    const coaches = plan.coaches.filter((c) => ids(c).includes(team.id)).length;
    const players = plan.players.filter((p) => ids(p).includes(team.id)).length;
    if (!coaches && !players) continue;
    const sentCoaches = members.filter((m) => m.role === 'COACH' && isActive(m) && ids(m).includes(team.id)).length;
    groups.push({ teamId: team.id, name: team.name, coaches, players, missingCoach: players > 0 && coaches + sentCoaches === 0 });
  }
  const noTeam = plan.coaches.filter((c) => ids(c).length === 0).length;
  if (noTeam) groups.push({ teamId: null, name: 'Utan lag', coaches: noTeam, players: 0, missingCoach: false });
  return groups;
}

/** Member ids split into backend-sized batches. */
export function sendBatches(ids: string[], size: number = SEND_BATCH_SIZE): string[][] {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += size) batches.push(ids.slice(i, i + size));
  return batches;
}

/** "Skicka 2 tränar- och 18 spelarinbjudningar till Ågrens Basketklubb?" */
export function sendSummary(coachCount: number, playerCount: number, clubName: string): string {
  let text: string;
  if (coachCount && playerCount) text = `${coachCount} tränar- och ${playerCount} spelarinbjudningar`;
  else if (coachCount) text = `${coachCount} ${coachCount === 1 ? 'tränarinbjudan' : 'tränarinbjudningar'}`;
  else text = `${playerCount} ${playerCount === 1 ? 'spelarinbjudan' : 'spelarinbjudningar'}`;
  return `Skicka ${text} till ${clubName}?`;
}

const RESULT_MESSAGES: Record<string, string> = {
  COACH_NOT_SENT: 'Klubbcoachen är inte skickad',
  NOT_A_DRAFT: 'Redan skickad',
  MEMBER_NOT_FOUND: 'Raden finns inte längre',
  ACCOUNT_EXISTS_WITHOUT_USER: 'Kontot finns men saknar användarprofil – kontakta utvecklare',
  NEW_COACH_REQUIRED: 'Välj en klubbcoach som tar över spelarna',
  NEW_COACH_NOT_FOUND: 'Den valda klubbcoachen finns inte',
  NOT_INVITED: 'Kan bara skickas igen till inbjudna',
  ALREADY_JOINED: 'Personen har redan anslutit',
  COACH_NOT_FOUND: 'Klubbcoachen finns inte',
  DIFFERENT_CLUB: 'Tillhör en annan klubb',
  NOT_AN_ACTIVE_PLAYER: 'Inte en aktiv spelare',
  NOT_A_COACH: 'Personen är inte tränare',
  NOT_A_PLAYER: 'Personen är inte spelare',
  CLUB_NOT_FOUND: 'Klubben finns inte',
  TEAM_NAME_REQUIRED: 'Ange ett lagnamn',
  TEAM_NAME_TOO_LONG: 'Lagnamnet får vara högst 30 tecken',
  TEAM_NAME_TAKEN: 'Det finns redan ett lag med det namnet',
  TARGET_TEAM_REQUIRED: 'Välj ett lag att flytta spelarna till',
  TARGET_TEAM_INVALID: 'Det valda laget går inte att flytta till',
  UNKNOWN_TEAMS: 'Filen innehåller lag som inte finns',
  TOO_MANY_ROWS: 'För många rader i ett anrop',
  PLAYER_ALREADY_IN_TEAM: 'Spelaren är redan i ett lag',
};

/** Swedish text for a backend result/error code (comma-separated codes allowed). */
export function resultMessage(message: string | null | undefined): string {
  if (!message) return '';
  return message
    .split(',')
    .map((code) => RESULT_MESSAGES[code.trim()] ?? CHECK_LABELS[code.trim() as DraftCheckCode] ?? code.trim())
    .join(', ');
}

export interface SendOutcome {
  sent: number;
  joined: number;
  emailFailed: MemberResult[];
  failed: MemberResult[];
}

export function summarizeResults(results: MemberResult[]): SendOutcome {
  return {
    sent: results.filter((r) => r.status === 'invited').length,
    joined: results.filter((r) => r.status === 'joined').length,
    emailFailed: results.filter((r) => r.status === 'email-failed'),
    failed: results.filter((r) => r.status === 'error'),
  };
}
