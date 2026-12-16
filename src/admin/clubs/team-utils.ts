import type { ClubMember, Team } from './club-api';
import { fullName, isActive } from './club-utils';

// Pure helpers for teams in the Clubs admin (teams contract §1). The backend
// keeps the same rules; these give immediate feedback in the UI.

export const TEAM_NAME_MAX = 30;

/** Same key as the backend's Team.nameKey: unique per club, case-insensitive. */
export function teamNameKey(name: string): string {
  return name.trim().toLocaleLowerCase('sv');
}

const collator = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' });

/** Natural sort order by name: U9, U14, U18. */
export function sortTeams<T extends Pick<Team, 'name'>>(teams: T[]): T[] {
  return [...teams].sort((a, b) => collator.compare(a.name, b.name));
}

/** Error text for a new or renamed team, or null when the name is fine. */
export function teamNameError(name: string, teams: Pick<Team, 'id' | 'name'>[], ownId?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Ange ett lagnamn.';
  if (trimmed.length > TEAM_NAME_MAX) return `Lagnamnet får vara högst ${TEAM_NAME_MAX} tecken.`;
  const key = teamNameKey(trimmed);
  // Name the existing team as it is written, not as typed.
  const existing = teams.find((t) => t.id !== ownId && teamNameKey(t.name) === key);
  if (existing) return `Det finns redan ett lag som heter ${existing.name}.`;
  return null;
}

export function teamIdsOf(m: Pick<ClubMember, 'teamIDs'>): string[] {
  return (m.teamIDs ?? []).filter(Boolean);
}

export function isInTeam(m: Pick<ClubMember, 'teamIDs'>, teamId: string): boolean {
  return teamIdsOf(m).includes(teamId);
}

const byName = (a: ClubMember, b: ClubMember) => fullName(a).localeCompare(fullName(b), 'sv');

/** Sent coaches (Inbjuden/Ansluten) on the team. Drafts don't count yet. */
export function coachesOfTeam(teamId: string, members: ClubMember[]): ClubMember[] {
  return members.filter((m) => m.role === 'COACH' && isActive(m) && isInTeam(m, teamId)).sort(byName);
}

/** Players on the team shown in admin: sent, drafts and declined, not removed. */
export function playersOfTeam(teamId: string, members: ClubMember[]): ClubMember[] {
  return members.filter((m) => m.role === 'PLAYER' && m.status !== 'REMOVED' && isInTeam(m, teamId));
}

export interface TeamStats {
  coaches: ClubMember[];
  /** Invited + joined players. */
  playerCount: number;
  /** Player drafts in the team. */
  draftCount: number;
  missingCoach: boolean;
}

export function teamStats(teamId: string, members: ClubMember[]): TeamStats {
  const coaches = coachesOfTeam(teamId, members);
  const players = playersOfTeam(teamId, members);
  return {
    coaches,
    playerCount: players.filter(isActive).length,
    draftCount: players.filter((m) => m.status === 'DRAFT').length,
    missingCoach: coaches.length === 0,
  };
}

/** Splits a file's `team` cell ("U16;U18") into trimmed names. */
/**
 * Team names in one import cell. ; is the documented separator; | and , are
 * also accepted because a semicolon CSV can't hold an unquoted ; in a cell.
 * So a team name can't contain any of ; | , in an import.
 */
export function splitTeamCell(cell: string): string[] {
  return cell
    .split(/[;|,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Team names in the file's `team` cells that don't exist in the club, unique
 * (case-insensitive), in first-seen spelling and order.
 */
export function unknownTeamNames(cells: string[], teams: Pick<Team, 'name'>[]): string[] {
  const known = new Set(teams.map((t) => teamNameKey(t.name)));
  const seen = new Map<string, string>();
  for (const cell of cells) {
    for (const name of splitTeamCell(cell)) {
      const key = teamNameKey(name);
      if (!known.has(key) && !seen.has(key)) seen.set(key, name);
    }
  }
  return [...seen.values()];
}
