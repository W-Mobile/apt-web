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

describe('overlay placement', () => {
  it('renders modal and drawer overlays on the body, outside spaced page content', () => {
    render(
      <div className="space-y-5" data-testid="page">
        <p>Sidan</p>
        <AddPeopleDrawer clubId="c1" clubName="Test Basketklubb" teams={[]} onClose={vi.fn()} onChanged={vi.fn()} />
        <Modal title="Nytt lag" onClose={vi.fn()} footer={null}>x</Modal>
      </div>,
    );
    for (const dialog of screen.getAllByRole('dialog')) {
      const overlay = dialog.getAttribute('aria-label') === 'Lägg till personer' ? dialog.parentElement! : dialog;
      expect(overlay.parentElement).toBe(document.body);
    }
  });
});
