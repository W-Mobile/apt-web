import { useEffect, useMemo, useState } from 'react';
import { ClubMember, DraftCheck, Team, validateDrafts } from './club-api';
import { checksByMember, localDraftChecks, mergeChecks } from './club-utils';

/** What the server checks depend on for one draft row. */
function signature(d: ClubMember): string {
  return [d.email, d.firstName, d.lastName, d.role, (d.teamIDs ?? []).join(',')].join('|');
}

/**
 * Local draft checks right away, plus the server's (already in club, other
 * club, existing account) shortly after the drafts change. Server checks for
 * rows that changed since the last run are ignored until it has run again.
 */
export function useDraftChecks(clubId: string, members: ClubMember[], teams: Team[]) {
  const drafts = useMemo(() => members.filter((m) => m.status === 'DRAFT'), [members]);
  const [serverChecks, setServerChecks] = useState<DraftCheck[]>([]);
  const [serverSigs, setServerSigs] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  const sigKey = drafts.map((d) => `${d.id}:${signature(d)}`).join(';');
  useEffect(() => {
    if (!drafts.length) {
      setServerChecks([]);
      setServerSigs(new Map());
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const sigs = new Map(drafts.map((d) => [d.id, signature(d)]));
      try {
        const checks = await validateDrafts(clubId);
        if (!cancelled) {
          setServerChecks(checks);
          setServerSigs(sigs);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          // Don't keep Skicka locked: fall back to the local checks and show the error.
          setServerChecks([]);
          setServerSigs(sigs);
          setError(err instanceof Error ? err.message : 'Kunde inte kontrollera utkasten.');
        }
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // drafts is captured through sigKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sigKey, clubId]);

  const staleIds = useMemo(
    () => new Set(drafts.filter((d) => serverSigs.get(d.id) !== signature(d)).map((d) => d.id)),
    [drafts, serverSigs],
  );
  const checks = useMemo(() => mergeChecks(localDraftChecks(members, teams), serverChecks, staleIds), [members, teams, serverChecks, staleIds]);
  const byMember = useMemo(() => checksByMember(checks), [checks]);

  return { checks, byMember, validating: staleIds.size > 0, error };
}
