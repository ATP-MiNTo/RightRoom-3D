import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { CLOSE_DELAY_MS, HoverMenu } from './HoverMenu';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function mount(onKey?: () => void) {
  if (onKey) window.addEventListener('keydown', onKey);
  const view = render(
    <div>
      <button type="button" data-testid="elsewhere">
        elsewhere
      </button>
      <HoverMenu
        label="Menu"
        panelLabel="Menu items"
        buttonTestId="menu-button"
        panelTestId="menu-panel"
      >
        <label>
          <input type="checkbox" data-testid="inside" /> inside
        </label>
      </HoverMenu>
    </div>,
  );
  return {
    ...view,
    cleanup: () => onKey && window.removeEventListener('keydown', onKey),
  };
}

const button = () => screen.getByTestId('menu-button');
const panel = () => screen.getByTestId('menu-panel');
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('HoverMenu', () => {
  it('starts closed, with the popup attributes on the button', () => {
    mount();
    expect(button()).toHaveAttribute('aria-haspopup', 'true');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(button()).toHaveAttribute('aria-controls', panel().id);
    expect(panel()).not.toBeVisible();
    expect(panel()).toHaveAttribute('role', 'group');
    expect(panel()).toHaveAttribute('aria-label', 'Menu items');
    expect(screen.queryByTestId('inside')).toBeNull();
  });

  it('opens on hover and closes after the delay when the pointer leaves', () => {
    mount();
    fireEvent.pointerEnter(button());
    expect(panel()).toBeVisible();
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.pointerLeave(button());
    wait(CLOSE_DELAY_MS - 10);
    expect(panel()).toBeVisible();
    wait(20);
    expect(panel()).not.toBeVisible();
  });

  it('stays open when the pointer comes back within the delay', () => {
    mount();
    fireEvent.pointerEnter(button());
    fireEvent.pointerLeave(button());
    wait(CLOSE_DELAY_MS / 2);
    fireEvent.pointerEnter(panel());
    wait(CLOSE_DELAY_MS * 2);
    expect(panel()).toBeVisible();
  });

  it('stays open while focus is inside, and closes when focus leaves', () => {
    mount();
    fireEvent.focus(button());
    expect(panel()).toBeVisible();
    fireEvent.pointerEnter(button());
    fireEvent.pointerLeave(button());
    wait(CLOSE_DELAY_MS * 2);
    expect(panel()).toBeVisible();
    const inside = screen.getByTestId('inside');
    fireEvent.blur(button(), { relatedTarget: inside });
    expect(panel()).toBeVisible();
    fireEvent.blur(inside, { relatedTarget: screen.getByTestId('elsewhere') });
    expect(panel()).not.toBeVisible();
  });

  it('pins on click so touch works, and a second click closes it', () => {
    mount();
    fireEvent.pointerEnter(button());
    fireEvent.click(button());
    fireEvent.pointerLeave(button());
    wait(CLOSE_DELAY_MS * 2);
    expect(panel()).toBeVisible();
    fireEvent.click(button());
    expect(panel()).not.toBeVisible();
  });

  it('opens on a click alone', () => {
    mount();
    fireEvent.click(button());
    expect(panel()).toBeVisible();
  });

  it('closes on Escape, returns focus to the button and keeps the key from the app', () => {
    const onKey = vi.fn();
    const { cleanup } = mount(onKey);
    fireEvent.click(button());
    const inside = screen.getByTestId('inside');
    inside.focus();
    fireEvent.keyDown(inside, { key: 'Escape' });
    expect(panel()).not.toBeVisible();
    expect(button()).toHaveFocus();
    expect(onKey).not.toHaveBeenCalled();
    cleanup();
  });

  it('lets Escape through when it is closed', () => {
    const onKey = vi.fn();
    const { cleanup } = mount(onKey);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onKey).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('closes on a press outside, but not inside', () => {
    mount();
    fireEvent.click(button());
    fireEvent.pointerDown(screen.getByTestId('inside'));
    expect(panel()).toBeVisible();
    fireEvent.pointerDown(screen.getByTestId('elsewhere'));
    expect(panel()).not.toBeVisible();
  });

  it('adds no pressed state or class unless asked', () => {
    mount();
    expect(button()).not.toHaveAttribute('aria-pressed');
    expect(button().className).toBe('');
  });

  it('shows the pressed state and class, and runs the click handler besides pinning', () => {
    const onButtonClick = vi.fn();
    render(
      <HoverMenu
        label="Tool"
        panelLabel="Tool items"
        buttonTestId="menu-button"
        panelTestId="menu-panel"
        pressed
        buttonClassName="active"
        onButtonClick={onButtonClick}
      >
        <span>item</span>
      </HoverMenu>,
    );
    expect(button()).toHaveAttribute('aria-pressed', 'true');
    expect(button()).toHaveClass('active');
    fireEvent.click(button());
    expect(onButtonClick).toHaveBeenCalledTimes(1);
    expect(panel()).toBeVisible();
    fireEvent.click(button());
    expect(onButtonClick).toHaveBeenCalledTimes(2);
    expect(panel()).not.toBeVisible();
  });
});
