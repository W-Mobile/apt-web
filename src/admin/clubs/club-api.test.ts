import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSend = vi.fn();
const mockClubCreate = vi.fn();
const mockUpdateClub = vi.fn();

vi.mock('../amplify-config', () => ({
  client: {
    models: { Club: { create: (...args: unknown[]) => mockClubCreate(...args) } },
    queries: {},
    mutations: {
      adminSendClubInvitations: (...args: unknown[]) => mockSend(...args),
      adminUpdateClub: (...args: unknown[]) => mockUpdateClub(...args),
    },
  },
}));

import { createClub, sendInvitations, updateClub } from './club-api';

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

describe('club teamsMigratedAt', () => {
  const input = { name: 'Test Basketklubb', licenseLimit: 25, endDate: '2027-08-31' };

  it('marks a new club as already on teams so the migration never touches it', async () => {
    mockClubCreate.mockResolvedValue({ data: { id: 'c1' }, errors: null });
    await createClub(input as never);
    const sent = mockClubCreate.mock.calls[0][0];
    expect(typeof sent.teamsMigratedAt).toBe('string');
    expect(Number.isNaN(Date.parse(sent.teamsMigratedAt))).toBe(false);
  });

  it('does not send teamsMigratedAt when a club is edited', async () => {
    mockUpdateClub.mockResolvedValue({ data: { status: 'ok', message: null, results: [] }, errors: null });
    await updateClub('c1', input as never);
    expect(mockUpdateClub.mock.calls[0][0]).not.toHaveProperty('teamsMigratedAt');
  });
});
