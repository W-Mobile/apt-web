import { client } from '../amplify-config';

// Club onboarding (spec: Krav-klubb-onboarding.md). Models and the admin
// mutations live in apt-backend (amplify/data/resource.ts, functions/club-admin).
// The client here is untyped, so the calls are typed locally below.

export type ClubRole = 'COACH' | 'PLAYER';
// DECLINED: the player tapped Decline in the app (accept step); no licence.
export type MemberStatus = 'DRAFT' | 'INVITED' | 'JOINED' | 'DECLINED' | 'REMOVED';

export interface Club {
  id: string;
  name: string;
  contactName: string | null;
  contactEmail: string | null;
  /** null = Unlimited */
  licenseLimit: number | null;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  createdAt: string;
}

export interface ClubMember {
  id: string;
  clubID: string;
  email: string;
  firstName: string;
  lastName: string;
  role: ClubRole | null;
  status: MemberStatus | null;
  /** @deprecated Read only by the backend migration (teams contract §1.4). */
  coachMemberID: string | null;
  /** @deprecated Replaced by teamIDs / the import column `team`. */
  coachEmail: string | null;
  /**
   * Teams of the person: exactly one for a player, 0..n for a coach. Written by
   * admin-web only on drafts; on sent members it mirrors the backend links.
   */
  teamIDs: string[] | null;
  userID: string | null;
  invitedAt: string | null;
  joinedAt: string | null;
  /** When the player declined the invitation (accept step). */
  declinedAt?: string | null;
  lastActiveAt: string | null;
  createdAt: string;
}

export interface Team {
  id: string;
  clubID: string;
  name: string;
  createdAt: string;
}

export interface ClubInput {
  name: string;
  contactName: string | null;
  contactEmail: string | null;
  licenseLimit: number | null;
  startDate: string;
  endDate: string;
}

export interface DraftInput {
  clubID: string;
  email: string;
  firstName: string;
  lastName: string;
  role: ClubRole;
  teamIDs?: string[];
  /** @deprecated removed once the old draft tab is gone */
  coachMemberID?: string | null;
  /** @deprecated removed once the old draft tab is gone */
  coachEmail?: string | null;
}

export type DraftPatch = Partial<Pick<ClubMember, 'email' | 'firstName' | 'lastName' | 'role' | 'teamIDs' | 'coachMemberID' | 'coachEmail'>>;

export type DraftCheckCode =
  | 'REQUIRED'
  | 'INVALID_EMAIL'
  | 'DUPLICATE_IN_LIST'
  | 'ALREADY_IN_CLUB'
  | 'BELONGS_TO_OTHER_CLUB'
  | 'EXISTING_ACCOUNT'
  | 'TEAM_REQUIRED'
  | 'TEAM_NOT_FOUND'
  | 'PLAYER_MULTIPLE_TEAMS'
  // Legacy codes, dropped with the old draft tab.
  | 'COACH_REQUIRED'
  | 'COACH_NOT_FOUND';

export interface DraftCheck {
  memberID: string;
  code: DraftCheckCode;
  severity: 'error' | 'info';
  field: string | null;
}

export interface MemberResult {
  memberID: string;
  email: string | null;
  status: 'invited' | 'joined' | 'resent' | 'updated' | 'removed' | 'email-failed' | 'error';
  message: string | null;
}

export interface OperationResult {
  status: 'ok' | 'partial' | 'error';
  message: string | null;
  updatedCount: number | null;
  licensesUsed: number | null;
  licenseLimit: number | null;
  results: MemberResult[] | null;
}

export interface TeamRef {
  teamID: string;
  name: string;
}

export interface TeamResult {
  status: 'ok' | 'error';
  message: string | null;
  team: TeamRef | null;
  movedCount: number | null;
}

/** One file row as sent to adminImportClubDrafts (teams contract §3.2). */
export interface ImportRowInput {
  firstName: string;
  lastName: string;
  email: string;
  /** 'player' | 'coach' | '' (empty = defaultRole) */
  role: string;
  /** Team names separated by ';' ('' = defaultTeamIDs) */
  team: string;
}

export interface ImportResult {
  status: 'ok' | 'error';
  message: string | null;
  unknownTeams: string[] | null;
  createdTeams: TeamRef[] | null;
  memberIDs: string[] | null;
  importedCount: number | null;
  needsActionCount: number | null;
}

/** Max rows per adminImportClubDrafts call (teams contract §3.2). */
export const IMPORT_BATCH_SIZE = 300;

/** Max members per adminSendClubInvitations call (backend MAX_SEND_BATCH). */
export const SEND_BATCH_SIZE = 25;

type AmplifyResult<T> = Promise<{ data: T | null; errors?: { message: string }[]; nextToken?: string | null }>;

interface ModelApi<T> {
  list(options?: Record<string, unknown>): AmplifyResult<T[]>;
  get(input: { id: string }): AmplifyResult<T>;
  create(input: Record<string, unknown>): AmplifyResult<T>;
  update(input: Record<string, unknown>, options?: { selectionSet?: string[] }): AmplifyResult<T>;
  delete(input: { id: string }): AmplifyResult<T>;
}

interface ClubModels {
  Club: ModelApi<Club>;
  ClubMember: ModelApi<ClubMember> & {
    listClubMemberByClubID(input: { clubID: string }, options?: Record<string, unknown>): AmplifyResult<ClubMember[]>;
  };
  Team: ModelApi<Team> & {
    listTeamByClubID(input: { clubID: string }, options?: Record<string, unknown>): AmplifyResult<Team[]>;
  };
  User: ModelApi<{ id: string }>;
}

interface ClubMutations {
  adminUpdateClub(input: ClubInput & { clubID: string }): AmplifyResult<OperationResult>;
  adminSendClubInvitations(input: { clubID: string; memberIDs: string[] }): AmplifyResult<OperationResult>;
  adminResendClubInvitation(input: { memberID: string }): AmplifyResult<OperationResult>;
  adminRemoveClubMember(input: { memberID: string }): AmplifyResult<OperationResult>;
  adminChangeClubCoach(input: { memberIDs: string[]; coachMemberID: string }): AmplifyResult<OperationResult>;
  adminCreateTeam(input: { clubID: string; name: string }): AmplifyResult<TeamResult>;
  adminRenameTeam(input: { teamID: string; name: string }): AmplifyResult<TeamResult>;
  adminDeleteTeam(input: { teamID: string; targetTeamID: string | null }): AmplifyResult<TeamResult>;
  adminAddTeamCoaches(input: { teamID: string; coachMemberIDs: string[] }): AmplifyResult<OperationResult>;
  adminRemoveTeamCoach(input: { teamID: string; coachMemberID: string }): AmplifyResult<OperationResult>;
  adminSetCoachTeams(input: { coachMemberID: string; teamIDs: string[] }): AmplifyResult<OperationResult>;
  adminMovePlayers(input: { memberIDs: string[]; targetTeamID: string }): AmplifyResult<OperationResult>;
  adminImportClubDrafts(input: {
    clubID: string;
    rows: ImportRowInput[];
    defaultRole: ClubRole;
    defaultTeamIDs: string[];
    createMissingTeams: boolean;
  }): AmplifyResult<ImportResult>;
}

interface ClubQueries {
  adminValidateClubDrafts(input: { clubID: string; memberIDs?: string[] }): AmplifyResult<{
    status: string;
    message: string | null;
    checks: DraftCheck[] | null;
  }>;
}

const models = client.models as unknown as ClubModels;
const mutations = client.mutations as unknown as ClubMutations;
const queries = client.queries as unknown as ClubQueries;

function throwOnErrors(errors?: { message: string }[]) {
  if (errors?.length) throw new Error(errors.map((e) => e.message).join(', '));
}

async function listAll<T>(fetchPage: (nextToken?: string) => AmplifyResult<T[]>): Promise<T[]> {
  const all: T[] = [];
  let nextToken: string | null | undefined = undefined;
  do {
    const page: Awaited<AmplifyResult<T[]>> = await fetchPage(nextToken ?? undefined);
    throwOnErrors(page.errors);
    all.push(...(page.data ?? []).filter(Boolean));
    nextToken = page.nextToken;
  } while (nextToken);
  return all;
}

/** Turns a backend OperationResult with status 'error' into a thrown Error. */
function unwrapOperation(res: Awaited<AmplifyResult<OperationResult>>): OperationResult {
  throwOnErrors(res.errors);
  if (!res.data) throw new Error('Inget svar från servern');
  if (res.data.status === 'error' && !res.data.results?.length) {
    throw new Error(res.data.message ?? 'Okänt fel');
  }
  return res.data;
}

/* ---------------------------------- Clubs --------------------------------- */

export async function listClubs(): Promise<Club[]> {
  return listAll((nextToken) => models.Club.list({ nextToken, limit: 1000 }));
}

export async function getClub(id: string): Promise<Club | null> {
  const { data, errors } = await models.Club.get({ id });
  throwOnErrors(errors);
  return data;
}

export async function createClub(input: ClubInput): Promise<Club> {
  const { data, errors } = await models.Club.create({ ...input });
  throwOnErrors(errors);
  if (!data) throw new Error('Inget svar från servern');
  return data;
}

/** Edit a club. A changed end date is applied to every member by the backend. */
export async function updateClub(clubID: string, input: ClubInput): Promise<OperationResult> {
  return unwrapOperation(await mutations.adminUpdateClub({ clubID, ...input }));
}

/* --------------------------------- Members -------------------------------- */

export async function listClubMembers(clubID: string): Promise<ClubMember[]> {
  return listAll((nextToken) => models.ClubMember.listClubMemberByClubID({ clubID }, { nextToken, limit: 1000 }));
}

/** Every membership row in every club (for the club list counters). */
export async function listAllMembers(): Promise<ClubMember[]> {
  return listAll((nextToken) => models.ClubMember.list({ nextToken, limit: 1000 }));
}

export async function createDraft(input: DraftInput): Promise<ClubMember> {
  const { data, errors } = await models.ClubMember.create({
    ...input,
    email: input.email.trim().toLowerCase(),
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    teamIDs: input.teamIDs ?? [],
    coachEmail: input.coachEmail ? input.coachEmail.trim().toLowerCase() : null,
    coachMemberID: input.coachMemberID ?? null,
    status: 'DRAFT',
  });
  throwOnErrors(errors);
  if (!data) throw new Error('Inget svar från servern');
  return data;
}

export async function updateDraft(id: string, patch: DraftPatch): Promise<void> {
  const input: Record<string, unknown> = { id, ...patch };
  if (typeof patch.email === 'string') input.email = patch.email.trim().toLowerCase();
  if (typeof patch.firstName === 'string') input.firstName = patch.firstName.trim();
  if (typeof patch.lastName === 'string') input.lastName = patch.lastName.trim();
  const { errors } = await models.ClubMember.update(input);
  throwOnErrors(errors);
}

export async function deleteDrafts(ids: string[]): Promise<void> {
  for (const id of ids) {
    const { errors } = await models.ClubMember.delete({ id });
    throwOnErrors(errors);
  }
}

/** Edit first/last name of a sent member (email can't change after sending). */
export async function updateMemberName(member: ClubMember, firstName: string, lastName: string): Promise<void> {
  const first = firstName.trim();
  const last = lastName.trim();
  const { errors } = await models.ClubMember.update({ id: member.id, firstName: first, lastName: last });
  throwOnErrors(errors);
  if (member.userID) {
    // Select only id: User has owner-only fields (preferredCategoryID,
    // preferredViewMode) that an admin may not read, and selecting them makes
    // the call return errors even though the update succeeded.
    const res = await models.User.update({ id: member.userID, firstName: first, lastName: last }, { selectionSet: ['id'] });
    throwOnErrors(res.errors);
  }
}

/* ------------------------------ Admin operations -------------------------- */

export async function validateDrafts(clubID: string): Promise<DraftCheck[]> {
  const { data, errors } = await queries.adminValidateClubDrafts({ clubID });
  throwOnErrors(errors);
  if (!data || data.status === 'error') throw new Error(data?.message ?? 'Kunde inte kontrollera utkasten');
  return (data.checks ?? []).filter(Boolean);
}

/** Sends one batch (max SEND_BATCH_SIZE). Use sendInvitationsInBatches for more. */
export async function sendInvitations(clubID: string, memberIDs: string[]): Promise<OperationResult> {
  const res = await mutations.adminSendClubInvitations({ clubID, memberIDs });
  throwOnErrors(res.errors);
  if (!res.data) throw new Error('Inget svar från servern');
  return res.data;
}

export async function resendInvitation(memberID: string): Promise<OperationResult> {
  return unwrapOperation(await mutations.adminResendClubInvitation({ memberID }));
}

/** @deprecated removed with the old players tab (adminChangeClubCoach is gone in the teams contract). */
export async function changeCoach(memberIDs: string[], coachMemberID: string): Promise<OperationResult> {
  return unwrapOperation(await mutations.adminChangeClubCoach({ memberIDs, coachMemberID }));
}

/** Removes a member from the club. A coach's teams simply lose that coach. */
export async function removeMember(memberID: string, _legacyNewCoachID?: string | null): Promise<OperationResult> {
  return unwrapOperation(await mutations.adminRemoveClubMember({ memberID }));
}

/* ---------------------------------- Teams --------------------------------- */

/** Turns a TeamResult with status 'error' into a thrown Error (message = code). */
function unwrapTeam(res: Awaited<AmplifyResult<TeamResult>>): TeamResult {
  throwOnErrors(res.errors);
  if (!res.data) throw new Error('Inget svar från servern');
  if (res.data.status === 'error') throw new Error(res.data.message ?? 'Okänt fel');
  return res.data;
}

export async function listTeams(clubID: string): Promise<Team[]> {
  return listAll((nextToken) => models.Team.listTeamByClubID({ clubID }, { nextToken, limit: 1000 }));
}

/** Every team in every club (for the club list counters). */
export async function listAllTeams(): Promise<Team[]> {
  return listAll((nextToken) => models.Team.list({ nextToken, limit: 1000 }));
}

export async function createTeam(clubID: string, name: string): Promise<TeamRef> {
  const res = unwrapTeam(await mutations.adminCreateTeam({ clubID, name: name.trim() }));
  if (!res.team) throw new Error('Inget svar från servern');
  return res.team;
}

export async function renameTeam(teamID: string, name: string): Promise<void> {
  unwrapTeam(await mutations.adminRenameTeam({ teamID, name: name.trim() }));
}

/** Deletes a team; with players (or player drafts) they move to targetTeamID first. */
export async function deleteTeam(teamID: string, targetTeamID: string | null): Promise<TeamResult> {
  return unwrapTeam(await mutations.adminDeleteTeam({ teamID, targetTeamID }));
}

export async function addTeamCoaches(teamID: string, coachMemberIDs: string[]): Promise<OperationResult> {
  return unwrapOperation(await mutations.adminAddTeamCoaches({ teamID, coachMemberIDs }));
}

export async function removeTeamCoach(teamID: string, coachMemberID: string): Promise<OperationResult> {
  return unwrapOperation(await mutations.adminRemoveTeamCoach({ teamID, coachMemberID }));
}

/** Replaces a coach's teams (drafts and sent coaches). */
export async function setCoachTeams(coachMemberID: string, teamIDs: string[]): Promise<OperationResult> {
  return unwrapOperation(await mutations.adminSetCoachTeams({ coachMemberID, teamIDs }));
}

/** Moves players (drafts and sent) to another team. */
export async function movePlayers(memberIDs: string[], targetTeamID: string): Promise<OperationResult> {
  return unwrapOperation(await mutations.adminMovePlayers({ memberIDs, targetTeamID }));
}

/**
 * One import call (max IMPORT_BATCH_SIZE rows). Returns the result as is,
 * including status 'error' with UNKNOWN_TEAMS so the caller can ask.
 */
export async function importDrafts(input: {
  clubID: string;
  rows: ImportRowInput[];
  defaultRole: ClubRole;
  defaultTeamIDs: string[];
  createMissingTeams: boolean;
}): Promise<ImportResult> {
  const res = await mutations.adminImportClubDrafts(input);
  throwOnErrors(res.errors);
  if (!res.data) throw new Error('Inget svar från servern');
  return res.data;
}
