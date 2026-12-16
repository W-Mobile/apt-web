import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSend = vi.fn();

vi.mock('../amplify-config', () => ({
  client: {
    models: {},
    queries: {},
    mutations: { adminSendClubInvitations: (...args: unknown[]) => mockSend(...args) },
  },
}));

import { sendInvitations } from './club-api';

describe('sendInvitations', () => {
  beforeEach(() => vi.clearAllMocks());

  it('throws the backend code when the whole call fails without row results', async () => {
    mockSend.mockResolvedValue({ data: { status: 'error', message: 'CLUB_NOT_FOUND', results: null } });
    await expect(sendInvitations('c1', ['m1'])).rejects.toThrow('CLUB_NOT_FOUND');
  });

  it('returns row results even when some rows failed', async () => {
    const results = [{ memberID: 'm1', email: 'a@example.com', status: 'error', message: 'INVALID_EMAIL' }];
    mockSend.mockResolvedValue({ data: { status: 'partial', message: null, results } });
    await expect(sendInvitations('c1', ['m1'])).resolves.toMatchObject({ results });
  });
});
