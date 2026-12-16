import { describe, it, expect } from 'vitest';
import type { ClubMember, DraftCheck } from './club-api';
import {
  countLicenses,
  groupSendByTeam,
  isExpired,
  isOverLimit,
  licenseLabel,
  localDraftChecks,
  mergeChecks,
  planSend,
  resultMessage,
  sendBatches,
  sendSummary,
} from './club-utils';

let seq = 0;
function member(fields: Partial<ClubMember>): ClubMember {
  seq += 1;
  return {
    id: `m${seq}`,
    clubID: 'c1',
    email: `p${seq}@example.com`,
    firstName: 'First',
    lastName: 'Last',
    role: 'PLAYER',
    status: 'DRAFT',
    coachMemberID: null,
    coachEmail: null,
    teamIDs: [],
    userID: null,
    invitedAt: null,
    joinedAt: null,
    lastActiveAt: null,
    createdAt: `2026-10-01T00:00:${String(seq).padStart(2, '0')}Z`,
    ...fields,
  };
}

describe('licences', () => {
  it('counts invited and joined players only', () => {
    const members = [
      member({ status: 'INVITED' }),
      member({ status: 'JOINED' }),
      member({ status: 'DRAFT' }),
      member({ status: 'REMOVED' }),
      member({ status: 'DECLINED' }), // declining frees the licence
      member({ role: 'COACH', status: 'JOINED' }),
    ];
    expect(countLicenses(members)).toBe(2);
  });

  it('formats limited and unlimited clubs', () => {
    expect(licenseLabel({ licenseLimit: 50 }, 32)).toBe('32 / 50');
    expect(licenseLabel({ licenseLimit: null }, 74)).toBe('74 · Obegränsat');
  });

  it('is over the limit only for limited clubs', () => {
    expect(isOverLimit({ licenseLimit: 50 }, 54)).toBe(true);
    expect(isOverLimit({ licenseLimit: 50 }, 50)).toBe(false);
    expect(isOverLimit({ licenseLimit: null }, 5000)).toBe(false);
  });

  it('marks a club expired after its end date', () => {
    expect(isExpired({ endDate: '2026-09-30' }, '2026-10-01')).toBe(true);
    expect(isExpired({ endDate: '2026-10-01' }, '2026-10-01')).toBe(false);
  });
});

describe('local draft checks', () => {
  const codes = (checks: DraftCheck[], id: string) => checks.filter((c) => c.memberID === id).map((c) => c.code);

  it('flags required fields, invalid email and the second duplicate', () => {
    const teams = [{ id: 'u16', name: 'U16' }];
    const coach = member({ role: 'COACH', email: 'coach@example.com' });
    const empty = member({ firstName: ' ', email: '', teamIDs: ['u16'] });
    const invalid = member({ email: 'playerb@example', teamIDs: ['u16'] });
    const first = member({ email: 'maja@example.com', teamIDs: ['u16'] });
    const dup = member({ email: 'MAJA@example.com', teamIDs: ['u16'] });
    const checks = localDraftChecks([coach, empty, invalid, first, dup], teams);

    expect(codes(checks, coach.id)).toEqual([]);
    expect(codes(checks, empty.id)).toEqual(['REQUIRED', 'REQUIRED']);
    expect(codes(checks, invalid.id)).toEqual(['INVALID_EMAIL']);
    expect(codes(checks, first.id)).toEqual([]);
    expect(codes(checks, dup.id)).toEqual(['DUPLICATE_IN_LIST']);
  });

  it('requires exactly one existing team for a player and known teams for a coach', () => {
    const teams = [{ id: 'u16', name: 'U16' }, { id: 'u18', name: 'U18' }];
    const noTeam = member({ teamIDs: [] });
    const ok = member({ teamIDs: ['u16'] });
    const two = member({ teamIDs: ['u16', 'u18'] });
    const gone = member({ teamIDs: ['deleted'] });
    const coachNone = member({ role: 'COACH', teamIDs: [] });
    const coachBad = member({ role: 'COACH', teamIDs: ['u16', 'deleted'] });
    const checks = localDraftChecks([noTeam, ok, two, gone, coachNone, coachBad], teams);

    expect(codes(checks, noTeam.id)).toEqual(['TEAM_REQUIRED']);
    expect(codes(checks, ok.id)).toEqual([]);
    expect(codes(checks, two.id)).toEqual(['PLAYER_MULTIPLE_TEAMS']);
    expect(codes(checks, gone.id)).toEqual(['TEAM_NOT_FOUND']);
    expect(codes(checks, coachNone.id)).toEqual([]);
    expect(codes(checks, coachBad.id)).toEqual(['TEAM_NOT_FOUND']);
  });

  it('ignores server checks for rows that changed since the server ran', () => {
    const server: DraftCheck[] = [
      { memberID: 'a', code: 'ALREADY_IN_CLUB', severity: 'error', field: 'email' },
      { memberID: 'b', code: 'EXISTING_ACCOUNT', severity: 'info', field: 'email' },
    ];
    const merged = mergeChecks([], server, new Set(['a']));
    expect(merged.map((c) => c.memberID)).toEqual(['b']);
  });
});

describe('send planning', () => {
  const teams = [
    { id: 'herr', clubID: 'c1', name: 'Herr A', createdAt: '' },
    { id: 'u18', clubID: 'c1', name: 'U18', createdAt: '' },
    { id: 'dam', clubID: 'c1', name: 'Dam A', createdAt: '' },
  ];

  it('sends drafts without errors, selected rows or all', () => {
    const coach = member({ role: 'COACH', email: 'coach2@example.com', teamIDs: ['u18'] });
    const p1 = member({ teamIDs: ['u18'] });
    const p2 = member({ teamIDs: ['u18'] });
    const broken = member({ email: 'bad', teamIDs: ['u18'] });
    const all = [coach, p1, p2, broken];
    const checks = localDraftChecks(all, teams);

    const everything = planSend(all, checks, new Set());
    expect(everything.coaches.map((m) => m.id)).toEqual([coach.id]);
    expect(everything.players.map((m) => m.id)).toEqual([p1.id, p2.id]);

    const onlyP1 = planSend(all, checks, new Set([p1.id, broken.id]));
    expect(onlyP1.coaches).toEqual([]);
    expect(onlyP1.players.map((m) => m.id)).toEqual([p1.id]);
  });

  it('groups the send per team and flags teams that end up without coach', () => {
    const sentCoach = member({ role: 'COACH', status: 'JOINED', teamIDs: ['herr'] });
    const coach4 = member({ role: 'COACH', teamIDs: ['herr', 'u18'] });
    const loner = member({ role: 'COACH', teamIDs: [] });
    const herr1 = member({ teamIDs: ['herr'] });
    const u18a = member({ teamIDs: ['u18'] });
    const dam1 = member({ teamIDs: ['dam'] });
    const plan = { coaches: [coach4, loner], players: [herr1, u18a, dam1] };

    expect(groupSendByTeam(plan, [sentCoach, coach4, loner, herr1, u18a, dam1], teams)).toEqual([
      { teamId: 'herr', name: 'Herr A', coaches: 1, players: 1, missingCoach: false },
      { teamId: 'u18', name: 'U18', coaches: 1, players: 1, missingCoach: false },
      { teamId: 'dam', name: 'Dam A', coaches: 0, players: 1, missingCoach: true },
      { teamId: null, name: 'Utan lag', coaches: 1, players: 0, missingCoach: false },
    ]);
  });

  it('splits ids into batches of 25', () => {
    const ids = Array.from({ length: 32 }, (_, i) => `m${i}`);
    expect(sendBatches(ids).map((b) => b.length)).toEqual([25, 7]);
  });

  it('writes the confirmation title in Swedish', () => {
    expect(sendSummary(2, 18, 'Test Basketklubb')).toBe('Skicka 2 tränar- och 18 spelarinbjudningar till Test Basketklubb?');
    expect(sendSummary(1, 0, 'Test Basketklubb')).toBe('Skicka 1 tränarinbjudan till Test Basketklubb?');
    expect(sendSummary(2, 0, 'Test Basketklubb')).toBe('Skicka 2 tränarinbjudningar till Test Basketklubb?');
    expect(sendSummary(0, 1, 'Test Basketklubb')).toBe('Skicka 1 spelarinbjudan till Test Basketklubb?');
  });

  it('translates team codes', () => {
    expect(resultMessage('TEAM_REQUIRED')).toBe('Välj lag.');
    expect(resultMessage('PLAYER_MULTIPLE_TEAMS')).toBe('En spelare kan bara vara i ett lag');
    expect(resultMessage('TEAM_NAME_TAKEN')).toBe('Det finns redan ett lag med det namnet');
    expect(resultMessage('TARGET_TEAM_REQUIRED')).toBe('Välj ett lag att flytta spelarna till');
  });

  it('translates backend codes', () => {
    expect(resultMessage('INVALID_EMAIL,TEAM_REQUIRED')).toBe('Ogiltig e-post, Välj lag.');
    expect(resultMessage('something else')).toBe('something else');
  });
});

describe('resultMessage for contract v0.4 codes', () => {
  it('explains delivery failures, too many teams and a player already in a team', () => {
    expect(resultMessage('DELIVERY_FAILED')).toBe('Flyttad, men lagets pass levererades inte – flytta igen för att försöka på nytt');
    expect(resultMessage('TOO_MANY_TEAMS')).toBe('För många lag: högst 10 per rad');
    expect(resultMessage('PLAYER_ALREADY_IN_TEAM')).toBe('Spelaren är redan i ett annat lag – ingen inbjudan skickades');
  });
});
