import { useState } from 'react';
import { AlertTriangle, Send } from 'lucide-react';
import { Club, ClubMember, DraftCheck, MemberResult, Team, sendInvitations } from './club-api';
import { Modal, primaryButton } from './club-ui';
import {
  countLicenses,
  fullName,
  groupSendByTeam,
  hasErrors,
  planSend,
  resultMessage,
  sendBatches,
  sendSummary,
  summarizeResults,
  type SendPlan,
} from './club-utils';
import { cancelButton } from './TeamNameModal';
import type { ActionNotice } from './useMemberActions';

interface DraftSenderProps {
  club: Club;
  members: ClubMember[];
  teams: Team[];
  checks: DraftCheck[];
  byMember: Map<string, DraftCheck[]>;
  validating: boolean;
  /** Selected rows; when it holds drafts, only those are sent. */
  selected: Set<string>;
  /** Limits the bar to these drafts (a team page); omit for the whole club. */
  scopeIds?: Set<string>;
  onSent: () => void;
  onShowErrors: () => void;
  onChanged: () => Promise<void>;
  onNotice: (notice: ActionNotice) => void;
}

/**
 * The sticky send bar ("{n} utkast · {x} behöver åtgärdas · Skicka
 * inbjudningar") and the confirmation grouped per team (teams spec §3.8,
 * design views 1, 3 and 5). Teams without coach give a warning, never a block.
 */
export function DraftSender({
  club,
  members,
  teams,
  checks,
  byMember,
  validating,
  selected,
  scopeIds,
  onSent,
  onShowErrors,
  onChanged,
  onNotice,
}: DraftSenderProps) {
  const [plan, setPlan] = useState<SendPlan | null>(null);
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);

  const drafts = members.filter((m) => m.status === 'DRAFT' && (!scopeIds || scopeIds.has(m.id)));
  if (drafts.length === 0) return null;

  const draftIds = new Set(drafts.map((d) => d.id));
  const selectedDrafts = new Set([...selected].filter((id) => draftIds.has(id)));
  const needsAction = drafts.filter((d) => hasErrors(byMember.get(d.id))).length;
  // Nothing selected: every draft in scope is a candidate.
  const candidates = selectedDrafts.size ? selectedDrafts : draftIds;
  const ready = drafts.filter((d) => candidates.has(d.id) && !hasErrors(byMember.get(d.id)));

  async function confirmSend(ids: string[]) {
    setPlan(null);
    const nameById = new Map(members.map((m) => [m.id, fullName(m) || m.email]));
    const results: MemberResult[] = [];
    let crashed: string | null = null;
    setSending({ done: 0, total: ids.length });
    try {
      for (const batch of sendBatches(ids)) {
        const res = await sendInvitations(club.id, batch);
        results.push(...(res.results ?? []).filter(Boolean));
        setSending((s) => (s ? { ...s, done: s.done + batch.length } : s));
      }
    } catch (err) {
      crashed = err instanceof Error ? err.message : 'Okänt fel';
    }
    setSending(null);
    onSent();
    await onChanged();

    const outcome = summarizeResults(results);
    const parts: string[] = [];
    if (outcome.sent) parts.push(`${outcome.sent} ${outcome.sent === 1 ? 'inbjudan skickad' : 'inbjudningar skickade'}`);
    if (outcome.joined) parts.push(`${outcome.joined} befintliga konton tillagda i klubben`);
    for (const r of outcome.failed) parts.push(`${nameById.get(r.memberID) ?? r.email}: ${resultMessage(r.message)}`);
    for (const r of outcome.emailFailed) {
      parts.push(`${nameById.get(r.memberID) ?? r.email}: inbjuden, men e-posten kunde inte skickas – använd Skicka inbjudan igen`);
    }
    if (crashed) parts.push(`avbröts: ${resultMessage(crashed)}`);
    const failed = !!crashed || outcome.failed.length > 0 || outcome.emailFailed.length > 0;
    onNotice({ kind: failed ? 'error' : 'info', text: parts.join(' · ') || 'Inget skickades.' });
  }

  return (
    <>
      <div className="sticky bottom-0 -mx-6 px-6 py-3 bg-stone-950/95 border-t border-stone-800 flex items-center justify-between gap-4">
        <span className="text-sm text-stone-300">
          {sending ? (
            `Skickar ${sending.done} / ${sending.total}…`
          ) : (
            <>
              <span>{drafts.length} utkast</span>
              {needsAction > 0 && (
                <>
                  {' · '}
                  <button type="button" onClick={onShowErrors} className="text-amber-300 underline-offset-2 hover:underline">
                    {needsAction} behöver åtgärdas
                  </button>
                </>
              )}
              {selectedDrafts.size > 0 && <span className="text-stone-500"> · skickar {selectedDrafts.size} valda</span>}
              {validating && <span className="text-stone-500"> · kontrollerar…</span>}
            </>
          )}
        </span>
        <button
          type="button"
          disabled={!!sending || validating || ready.length === 0}
          onClick={() => setPlan(planSend(members, checks, candidates))}
          className={`${primaryButton} inline-flex items-center gap-2`}
        >
          <Send className="w-4 h-4" />Skicka inbjudningar
        </button>
      </div>

      {plan && (
        <SendConfirmModal
          club={club}
          members={members}
          teams={teams}
          plan={plan}
          skipped={[...candidates].length - plan.coaches.length - plan.players.length}
          onCancel={() => setPlan(null)}
          onConfirm={() => void confirmSend([...plan.coaches, ...plan.players].map((m) => m.id))}
        />
      )}
    </>
  );
}

function SendConfirmModal({
  club,
  members,
  teams,
  plan,
  skipped,
  onCancel,
  onConfirm,
}: {
  club: Club;
  members: ClubMember[];
  teams: Team[];
  plan: SendPlan;
  skipped: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const total = plan.coaches.length + plan.players.length;
  const groups = groupSendByTeam(plan, members, teams);
  const after = countLicenses(members) + plan.players.length;
  const overLimit = club.licenseLimit !== null && after > club.licenseLimit;
  const afterLabel = club.licenseLimit === null ? `${after} · Obegränsat` : `${after} / ${club.licenseLimit}`;

  return (
    <Modal
      title={total ? sendSummary(plan.coaches.length, plan.players.length, club.name) : 'Inget att skicka'}
      onClose={onCancel}
      width="max-w-lg"
      footer={
        <>
          <button type="button" onClick={onCancel} className={cancelButton}>Avbryt</button>
          <button type="button" disabled={total === 0} onClick={onConfirm} className={primaryButton}>
            Skicka {total} {total === 1 ? 'inbjudan' : 'inbjudningar'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <ul className="rounded-xl border border-stone-700 divide-y divide-stone-800">
          {groups.map((g) => (
            <li key={g.teamId ?? 'none'} data-testid="send-group" className="flex items-center justify-between px-3 py-2 text-sm">
              <span className="text-white">{g.name}</span>
              <span className="text-stone-400">
                {[g.coaches ? `${g.coaches} tränare` : '', g.players ? `${g.players} spelare` : ''].filter(Boolean).join(' · ')}
              </span>
            </li>
          ))}
        </ul>

        {groups
          .filter((g) => g.missingCoach)
          .map((g) => (
            <p key={g.teamId} className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-sm text-amber-200">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              {g.name} saknar tränare – spelarna syns inte för någon tränare förrän du lägger till en.
            </p>
          ))}

        <p className="text-sm text-stone-300">Klubben får {afterLabel} spelare.</p>

        {overLimit && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-sm text-amber-200">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            Detta ger {afterLabel} spelare. Inbjudningarna skickas ändå – hantera avtalet manuellt.
          </p>
        )}

        {skipped > 0 && (
          <p className="text-xs text-stone-400">
            {skipped} {skipped === 1 ? 'rad' : 'rader'} med fel skickas inte och ligger kvar som utkast.
          </p>
        )}
      </div>
    </Modal>
  );
}
