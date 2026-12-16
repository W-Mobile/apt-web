import { describe, it, expect } from 'vitest';
import type { ClubMember, Team } from './club-api';
import {
  coachesOfTeam,
  playersOfTeam,
  sortTeams,
  splitTeamCell,
  teamNameError,
  teamNameKey,
  teamStats,
  unknownTeamNames,
} from './team-utils';

function team(id: string, name: string): Team {
  return { id, clubID: 'c1', name, createdAt: '' };
}

let seq = 0;
function member(fields: Partial<ClubMember>): ClubMember {
  seq += 1;
  return {
    id: `m${seq}`,
    clubID: 'c1',
    email: `p${seq}@example.com`,
    firstName: 'First',
    lastName: `Last${seq}`,
    role: 'PLAYER',
    status: 'JOINED',
    coachMemberID: null,
    coachEmail: null,
    teamIDs: [],
    userID: null,
    invitedAt: null,
    joinedAt: null,
    lastActiveAt: null,
    createdAt: '',
    ...fields,
  };
}

describe('team names', () => {
  it('builds a case-insensitive key from a trimmed name', () => {
    expect(teamNameKey('  Herr A ')).toBe('herr a');
    expect(teamNameKey('ÅGREN')).toBe('ågren');
  });

  it('sorts teams in natural order', () => {
    const sorted = sortTeams([team('a', 'U18'), team('b', 'U9'), team('c', 'Herr A'), team('d', 'U14')]);
    expect(sorted.map((t) => t.name)).toEqual(['Herr A', 'U9', 'U14', 'U18']);
  });

  it('rejects empty, too long and duplicate names (any letter case)', () => {
    const teams = [team('a', 'U18')];
    expect(teamNameError('   ', teams)).toBe('Ange ett lagnamn.');
    expect(teamNameError('x'.repeat(31), teams)).toBe('Lagnamnet får vara högst 30 tecken.');
    expect(teamNameError('u18', teams)).toBe('Det finns redan ett lag som heter U18.');
    expect(teamNameError('U16', teams)).toBeNull();
  });

  it('allows keeping the same name with other letter case when renaming', () => {
    expect(teamNameError('u18', [team('a', 'U18')], 'a')).toBeNull();
  });
});

describe('splitTeamCell', () => {
  it('splits on ;, | and , and drops blanks', () => {
    expect(splitTeamCell(' U16 ; U18|Dam, Herr A ;;')).toEqual(['U16', 'U18', 'Dam', 'Herr A']);
  });
});

describe('team membership', () => {
  it('lists active coaches and non-removed players of a team', () => {
    const coach3 = member({ role: 'COACH', status: 'INVITED', teamIDs: ['u16'] });
    const draftCoach = member({ role: 'COACH', status: 'DRAFT', teamIDs: ['u16'] });
    const gone = member({ role: 'COACH', status: 'REMOVED', teamIDs: [] });
    const p1 = member({ teamIDs: ['u16'] });
    const p2 = member({ teamIDs: ['u18'] });
    const removed = member({ status: 'REMOVED', teamIDs: ['u16'] });
    const all = [coach3, draftCoach, gone, p1, p2, removed];

    expect(coachesOfTeam('u16', all).map((m) => m.id)).toEqual([coach3.id]);
    expect(playersOfTeam('u16', all).map((m) => m.id)).toEqual([p1.id]);
  });

  it('counts players, drafts and flags a team without coach', () => {
    const coach = member({ role: 'COACH', teamIDs: ['u18'] });
    const members = [
      coach,
      member({ teamIDs: ['u18'] }),
      member({ status: 'INVITED', teamIDs: ['u18'] }),
      member({ status: 'DECLINED', teamIDs: ['u18'] }),
      member({ status: 'DRAFT', teamIDs: ['u18'] }),
      member({ status: 'DRAFT', teamIDs: ['dam'] }),
    ];
    expect(teamStats('u18', members)).toEqual({ coaches: [coach], playerCount: 2, draftCount: 1, missingCoach: false });
    expect(teamStats('dam', members)).toMatchObject({ playerCount: 0, draftCount: 1, missingCoach: true });
  });
});

describe('unknownTeamNames', () => {
  it('returns team names from the file that do not exist, unique and case-insensitive', () => {
    const teams = [team('a', 'U18'), team('b', 'Herr A')];
    expect(unknownTeamNames(['u18', 'U16;herr a', ' Dam B ; u16', '', 'DAM B'], teams)).toEqual(['U16', 'Dam B']);
  });
});
