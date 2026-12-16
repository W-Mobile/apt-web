import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from './club-ui';
import { AddPeopleDrawer } from './AddPeopleDrawer';

vi.mock('../contexts/NavigationGuardContext', () => ({
  useNavigationGuard: () => ({ navigate: vi.fn(), setDirty: vi.fn() }),
}));

describe('Escape closes the top layer', () => {
  it('closes a modal', async () => {
    const onClose = vi.fn();
    render(<Modal title="Nytt lag" onClose={onClose} footer={null}>x</Modal>);
    await userEvent.setup().keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes the drawer', async () => {
    const onClose = vi.fn();
    render(<AddPeopleDrawer clubId="c1" clubName="Test Basketklubb" teams={[]} onClose={onClose} onChanged={vi.fn()} />);
    await userEvent.setup().keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes only the modal when it is open over the drawer', async () => {
    const closeDrawer = vi.fn();
    const closeModal = vi.fn();
    render(
      <>
        <AddPeopleDrawer clubId="c1" clubName="Test Basketklubb" teams={[]} onClose={closeDrawer} onChanged={vi.fn()} />
        <Modal title="2 lag finns inte" onClose={closeModal} footer={null}>x</Modal>
      </>,
    );
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    await userEvent.setup().keyboard('{Escape}');
    expect(closeModal).toHaveBeenCalledTimes(1);
    expect(closeDrawer).not.toHaveBeenCalled();
  });
});
