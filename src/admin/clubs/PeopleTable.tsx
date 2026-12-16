import { useState } from 'react';
import { ArrowRightLeft, Mail, Pencil, Trash2, UserMinus, Users } from 'lucide-react';
import {
  Club,
  ClubMember,
  DraftCheck,
  MemberResult,
  OperationResult,
  Team,
  addTeamCoaches,
  deleteDrafts,
  movePlayers,
  removeMember,
  resendInvitation,
  setCoachTeams,
  updateDraft,
  updateMemberName,
} from './club-api';
import { EditNameModal } from './ClubMemberModals';
import { RolePill, RowMenu, StatusPill, TeamChip, inputClass, type RowMenuItem } from './club-ui';
import { checkLabel, fullName } from './club-utils';
import {
  AddToTeamModal,
  ConfirmModal,
  EditCoachTeamsModal,
  EditDraftModal,
  MovePlayersModal,
  RemoveCoachFromClubModal,
  teamNames,
} from './TeamModals';
import { teamIdsOf } from './team-utils';

export type RunAction = (action: () => Promise<OperationResult | void>, successText: string) => Promise<void>;

export interface PeopleTableProps {
  club: Club;
  /** The rows to show (already filtered by the parent). */
  rows: ClubMember[];
  /** Everyone in the club (for team names and counts). */
  members: ClubMember[];
  teams: Team[];
  /** Set on a team page: the table drops the Roll and Lag columns. */
  currentTeam?: Team | null;
  /** Draft checks per member id. */
  checks: Map<string, DraftCheck[]>;
  selected: Set<string>;
  onSelectedChange: (selected: Set<string>) => void;
  run: RunAction;
  busy: boolean;
  onChanged: () => Promise<void>;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * The people table used on the team page and in the Personer tab (teams spec
 * §3.4–3.5): checkbox, name, e-mail, status, last activity, row menu, and a
 * bulk bar for the selected rows.
 */
export function PeopleTable({ club, rows, members, teams, currentTeam, checks, selected, onSelectedChange, run, busy }: PeopleTableProps) {
  const [moving, setMoving] = useState<ClubMember[] | null>(null);
  const [editingTeams, setEditingTeams] = useState<ClubMember | null>(null);
  const [removingCoach, setRemovingCoach] = useState<ClubMember | null>(null);
  const [addingToTeam, setAddingToTeam] = useState<ClubMember[] | null>(null);
  const [editingDraft, setEditingDraft] = useState<ClubMember | null>(null);
  const [renaming, setRenaming] = useState<ClubMember | null>(null);
  const [removing, setRemoving] = useState<ClubMember[] | null>(null);

  const selectable = rows.filter((m) => m.status !== 'REMOVED');
  const chosen = selectable.filter((m) => selected.has(m.id));
  const chosenPlayers = chosen.filter((m) => m.role === 'PLAYER');
  const chosenCoaches = chosen.filter((m) => m.role === 'COACH');
  const allSelected = selectable.length > 0 && selectable.every((m) => selected.has(m.id));
  const clubMode = !currentTeam;

  function setDraftTeam(m: ClubMember, teamId: string) {
    void run(() => updateDraft(m.id, { teamIDs: teamId ? [teamId] : [] }), 'Laget är ändrat.');
  }

  function teamCell(m: ClubMember) {
    if (m.status === 'DRAFT' && m.role === 'PLAYER') {
      const hasError = (checks.get(m.id) ?? []).some((c) => c.field === 'team');
      return (
        <select
          aria-label={`Lag för ${m.email}`}
          value={(m.teamIDs ?? [])[0] ?? ''}
          disabled={busy}
          onChange={(e) => setDraftTeam(m, e.target.value)}
          className={`${inputClass} py-1 ${hasError ? 'border-red-500/60 text-red-300' : ''}`}
        >
          <option value="">Välj lag</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      );
    }
    const names = teamNames(m, teams);
    if (!names.length) return <span className="text-stone-500">–</span>;
    return (
      <span className="flex flex-wrap gap-1">
        {names.map((n) => (
          <TeamChip key={n} name={n} />
        ))}
      </span>
    );
  }

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelectedChange(next);
  }

  function clearSelection(ids: string[]) {
    onSelectedChange(new Set([...selected].filter((id) => !ids.includes(id))));
  }

  function removeRows(people: ClubMember[]) {
    const drafts = people.filter((m) => m.status === 'DRAFT').map((m) => m.id);
    const sent = people.filter((m) => m.status !== 'DRAFT');
    clearSelection(people.map((m) => m.id));
    const text =
      people.length === 1
        ? `${fullName(people[0]) || people[0].email} är borttagen${people[0].status === 'DRAFT' ? '' : ' från klubben'}.`
        : `${people.length} personer är borttagna.`;
    void run(async () => {
      if (drafts.length) await deleteDrafts(drafts);
      for (const m of sent) await removeMember(m.id);
    }, text);
  }

  function menuFor(m: ClubMember): RowMenuItem[] {
    if (m.status === 'REMOVED') return [];
    const isCoach = m.role === 'COACH';
    if (m.status === 'DRAFT') {
      return [
        { label: 'Redigera', icon: <Pencil className="w-4 h-4" />, onSelect: () => setEditingDraft(m) },
        { label: 'Flytta till lag', icon: <ArrowRightLeft className="w-4 h-4" />, hidden: isCoach, onSelect: () => setMoving([m]) },
        { label: 'Ändra lag', icon: <Users className="w-4 h-4" />, hidden: !isCoach, onSelect: () => setEditingTeams(m) },
        { label: 'Ta bort', icon: <Trash2 className="w-4 h-4" />, danger: true, onSelect: () => removeRows([m]) },
      ];
    }
    const declined = m.status === 'DECLINED';
    return [
      {
        label: 'Flytta till annat lag',
        icon: <ArrowRightLeft className="w-4 h-4" />,
        hidden: isCoach || declined,
        onSelect: () => setMoving([m]),
      },
      { label: 'Ändra lag', icon: <Users className="w-4 h-4" />, hidden: !isCoach, onSelect: () => setEditingTeams(m) },
      {
        label: 'Skicka inbjudan igen',
        icon: <Mail className="w-4 h-4" />,
        hidden: m.status !== 'INVITED' && !declined,
        onSelect: () => void run(() => resendInvitation(m.id), `Ny inbjudan skickad till ${fullName(m)}.`),
      },
      { label: 'Redigera namn', icon: <Pencil className="w-4 h-4" />, hidden: declined, onSelect: () => setRenaming(m) },
      {
        label: 'Ta bort från klubben',
        icon: <UserMinus className="w-4 h-4" />,
        danger: true,
        onSelect: () => (isCoach ? setRemovingCoach(m) : setRemoving([m])),
      },
    ];
  }

  return (
    <div className="space-y-3">
      {chosen.length > 0 && (
        <div role="toolbar" aria-label="Markerade" className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-700 px-3 py-2 text-sm">
          <span className="font-semibold text-white">{chosen.length} valda</span>
          <span className="text-stone-700">|</span>
          {chosenPlayers.length > 0 && (
            <button type="button" disabled={busy} onClick={() => setMoving(chosenPlayers)} className="inline-flex items-center gap-1.5 text-stone-200 hover:text-white">
              <ArrowRightLeft className="w-4 h-4" />Flytta till lag
            </button>
          )}
          {chosenCoaches.length > 0 && (
            <button type="button" disabled={busy} onClick={() => setAddingToTeam(chosenCoaches)} className="inline-flex items-center gap-1.5 text-stone-200 hover:text-white">
              <Users className="w-4 h-4" />Lägg till i lag
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => setRemoving(chosen)} className="inline-flex items-center gap-1.5 text-red-400 hover:text-red-300">
            <Trash2 className="w-4 h-4" />Ta bort
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-stone-500 text-center py-8 text-sm">Inga personer matchar.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-stone-400 border-b border-stone-800">
            <tr>
              <th className="w-10 py-3">
                <input
                  type="checkbox"
                  aria-label="Markera alla"
                  checked={allSelected}
                  onChange={() => onSelectedChange(allSelected ? new Set() : new Set(selectable.map((m) => m.id)))}
                  className="w-4 h-4 accent-[#F24E1E]"
                />
              </th>
              <th className="text-left font-medium px-3 py-3">Namn</th>
              <th className="text-left font-medium px-3 py-3">E-post</th>
              {clubMode && <th className="text-left font-medium px-3 py-3">Roll</th>}
              {clubMode && <th className="text-left font-medium px-3 py-3">Lag</th>}
              <th className="text-left font-medium px-3 py-3">Status</th>
              <th className="text-left font-medium px-3 py-3">Senast aktiv</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const errors = (checks.get(m.id) ?? []).filter((c) => c.severity === 'error');
              const items = menuFor(m);
              return (
                <tr key={m.id} className={`border-b border-stone-800/60 align-top ${selected.has(m.id) ? 'bg-stone-800/40' : ''}`}>
                  <td className="py-2.5">
                    {m.status !== 'REMOVED' && (
                      <input
                        type="checkbox"
                        aria-label={`Markera ${m.email}`}
                        checked={selected.has(m.id)}
                        onChange={() => toggle(m.id)}
                        className="w-4 h-4 accent-[#F24E1E]"
                      />
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-medium text-white">{fullName(m) || <span className="text-red-400">Namn saknas</span>}</td>
                  <td className="px-3 py-2.5 text-stone-300">
                    {m.email || '—'}
                    {errors.length > 0 && <div className="text-xs text-red-400 mt-0.5">{checkLabel(errors[0].code)}</div>}
                  </td>
                  {clubMode && <td className="px-3 py-2.5"><RolePill role={m.role} /></td>}
                  {clubMode && <td className="px-3 py-2.5 min-w-[8rem]">{teamCell(m)}</td>}
                  <td className="px-3 py-2.5"><StatusPill status={m.status} /></td>
                  <td className="px-3 py-2.5 text-stone-400 tabular-nums">{formatDateTime(m.lastActiveAt)}</td>
                  <td className="px-3 py-2.5 text-right">
                    {items.some((i) => !i.hidden) && <RowMenu label={`Åtgärder för ${m.email}`} items={items} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {moving && (
        <MovePlayersModal
          players={moving}
          teams={teams}
          fromTeam={currentTeam}
          onCancel={() => setMoving(null)}
          onConfirm={(target) => {
            const ids = moving.map((m) => m.id);
            const targetName = teams.find((t) => t.id === target)?.name ?? '';
            setMoving(null);
            clearSelection(ids);
            void run(() => movePlayers(ids, target), ids.length === 1 ? `Spelaren är flyttad till ${targetName}.` : `${ids.length} spelare är flyttade till ${targetName}.`);
          }}
        />
      )}

      {editingTeams && (
        <EditCoachTeamsModal
          coach={editingTeams}
          members={members}
          teams={teams}
          onCancel={() => setEditingTeams(null)}
          onConfirm={(ids) => {
            const coach = editingTeams;
            setEditingTeams(null);
            void run(() => setCoachTeams(coach.id, ids), `Lagen för ${fullName(coach)} är sparade.`);
          }}
        />
      )}

      {removingCoach && (
        <RemoveCoachFromClubModal
          coach={removingCoach}
          members={members}
          teams={teams}
          onCancel={() => setRemovingCoach(null)}
          onConfirm={() => {
            const coach = removingCoach;
            setRemovingCoach(null);
            clearSelection([coach.id]);
            void run(() => removeMember(coach.id), `${fullName(coach)} är borttagen från klubben.`);
          }}
        />
      )}

      {addingToTeam && (
        <AddToTeamModal
          count={addingToTeam.length}
          teams={teams}
          onCancel={() => setAddingToTeam(null)}
          onConfirm={(teamId) => {
            const coaches = addingToTeam;
            setAddingToTeam(null);
            clearSelection(coaches.map((c) => c.id));
            void run(async () => {
              // Sent coaches: add a link (backend keeps their other teams). Drafts
              // keep teams on the row, so append the team there.
              const results: MemberResult[] = [];
              const sent = coaches.filter((c) => c.status !== 'DRAFT' && !teamIdsOf(c).includes(teamId)).map((c) => c.id);
              if (sent.length) results.push(...((await addTeamCoaches(teamId, sent)).results ?? []));
              for (const c of coaches.filter((x) => x.status === 'DRAFT' && !teamIdsOf(x).includes(teamId))) {
                results.push(...((await setCoachTeams(c.id, [...teamIdsOf(c), teamId])).results ?? []));
              }
              const failed = results.some((r) => r.status === 'error');
              return { status: failed ? 'partial' : 'ok', message: null, updatedCount: null, licensesUsed: null, licenseLimit: null, results };
            }, `${coaches.length} tränare är tillagda i laget.`);
          }}
        />
      )}

      {editingDraft && (
        <EditDraftModal
          draft={editingDraft}
          onCancel={() => setEditingDraft(null)}
          onConfirm={(patch) => {
            const draft = editingDraft;
            setEditingDraft(null);
            void run(() => updateDraft(draft.id, patch), 'Utkastet är sparat.');
          }}
        />
      )}

      {renaming && (
        <EditNameModal
          member={renaming}
          onCancel={() => setRenaming(null)}
          onConfirm={(first, last) => {
            const member = renaming;
            setRenaming(null);
            void run(() => updateMemberName(member, first, last), 'Namnet är uppdaterat.');
          }}
        />
      )}

      {removing && (
        <ConfirmModal
          title={
            removing.length === 1
              ? `Ta bort ${fullName(removing[0]) || removing[0].email} från ${club.name}?`
              : `Ta bort ${removing.length} personer?`
          }
          message="Utkast tas bort direkt. Skickade personer förlorar klubbens licens; kontot finns kvar."
          confirmLabel="Ta bort"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const people = removing;
            setRemoving(null);
            removeRows(people);
          }}
        />
      )}
    </div>
  );
}
