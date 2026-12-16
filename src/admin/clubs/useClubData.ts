import { useCallback, useEffect, useState } from 'react';
import { Club, ClubMember, Team, getClub, listClubMembers, listTeams } from './club-api';
import { sortTeams } from './team-utils';

/** Loads a club with its members and teams (teams in natural sort order). */
export function useClubData(clubId: string) {
  const [club, setClub] = useState<Club | null>(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [c, m, t] = await Promise.all([getClub(clubId), listClubMembers(clubId), listTeams(clubId)]);
      setClub(c);
      setMembers(m);
      setTeams(sortTeams(t));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte hämta klubben.');
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { club, members, teams, loading, error, reload };
}
