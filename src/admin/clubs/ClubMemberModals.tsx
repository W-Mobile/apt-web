import { useState } from 'react';
import type { ClubMember } from './club-api';
import { Modal, inputClass, primaryButton } from './club-ui';

const cancelButton = 'px-4 py-2 text-sm text-stone-300 hover:text-white rounded-xl border border-stone-700';

/** Edit first and last name. Email can't change after sending (spec §2.7). */
export function EditNameModal({
  member,
  onCancel,
  onConfirm,
}: {
  member: ClubMember;
  onCancel: () => void;
  onConfirm: (firstName: string, lastName: string) => void;
}) {
  const [firstName, setFirstName] = useState(member.firstName);
  const [lastName, setLastName] = useState(member.lastName);
  const valid = !!firstName.trim() && !!lastName.trim();
  return (
    <Modal
      title="Redigera namn"
      onClose={onCancel}
      footer={
        <>
          <button type="button" onClick={onCancel} className={cancelButton}>Avbryt</button>
          <button type="button" disabled={!valid} onClick={() => onConfirm(firstName, lastName)} className={primaryButton}>Spara</button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="edit-first" className="block text-sm text-stone-300 mb-1">Förnamn</label>
            <input id="edit-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="edit-last" className="block text-sm text-stone-300 mb-1">Efternamn</label>
            <input id="edit-last" value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputClass} />
          </div>
        </div>
        <p className="text-xs text-stone-500">
          E-post ({member.email}) kan inte ändras efter att inbjudan skickats. Ta bort personen och bjud in igen i stället.
        </p>
      </div>
    </Modal>
  );
}
