import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ClubMember } from './club-api';
import { useDraftChecks } from './useDraftChecks';

const mockValidate = vi.fn();

vi.mock('./club-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./club-api')>()),
  validateDrafts: (...args: unknown[]) => mockValidate(...args),
}));

const draft: ClubMember = { id: 'd1', clubID: 'c1', email: 'a@example.com', firstName: 'A', lastName: 'B', role: 'PLAYER', status: 'DRAFT', coachMemberID: null, coachEmail: null, teamIDs: ['t1'], userID: null, invitedAt: null, joinedAt: null, lastActiveAt: null, createdAt: '' };
const members = [draft];
const teams = [{ id: 't1', clubID: 'c1', name: 'U16', createdAt: '' }];

describe('useDraftChecks', () => {
  it('stops validating and reports the error when the server check fails', async () => {
    mockValidate.mockRejectedValue(new Error('Nätverksfel'));
    const { result } = renderHook(() => useDraftChecks('c1', members, teams));
    expect(result.current.validating).toBe(true);
    await waitFor(() => expect(result.current.error).toBe('Nätverksfel'), { timeout: 2000 });
    expect(result.current.validating).toBe(false);
  });
});
