import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMemberActions } from './useMemberActions';

describe('useMemberActions', () => {
  it('tells the admin to move again when the team pass was not delivered', async () => {
    const { result } = renderHook(() => useMemberActions(vi.fn()));
    await act(() =>
      result.current.run(
        async () => ({
          status: 'partial',
          message: null,
          updatedCount: 1,
          licensesUsed: null,
          licenseLimit: null,
          results: [{ memberID: 'p1', email: 'p1@example.com', status: 'error', message: 'DELIVERY_FAILED' }],
        }),
        '1 spelare är flyttad.',
      ),
    );
    expect(result.current.notice).toEqual({
      kind: 'error',
      text: 'p1@example.com: Flyttad, men lagets pass levererades inte – flytta igen för att försöka på nytt',
    });
  });
});
