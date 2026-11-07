import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { HINTS } from './hints';
import { InfoHint } from './InfoHint';

const renderHint = () => render(<InfoHint hint="wall-thickness" label="thickness" />);
const icon = () => screen.getByRole('button', { name: 'About thickness' });
const pop = () => document.getElementById(icon().getAttribute('aria-describedby')!)!;

describe('InfoHint', () => {
  it('is hidden until asked for', () => {
    renderHint();
    expect(pop()).not.toBeVisible();
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(icon()).toHaveAttribute('aria-expanded', 'false');
  });

  it('names the icon and points at the explanation', () => {
    renderHint();
    expect(pop()).toHaveAttribute('role', 'tooltip');
    expect(pop()).toHaveTextContent(HINTS['wall-thickness']);
    expect(icon()).toHaveAccessibleDescription(HINTS['wall-thickness']);
  });

  it('shows on mouse hover and hides when the mouse leaves', () => {
    renderHint();
    fireEvent.mouseEnter(icon());
    expect(screen.getByRole('tooltip')).toBeVisible();
    expect(icon()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.mouseLeave(icon());
    expect(pop()).not.toBeVisible();
    expect(icon()).toHaveAttribute('aria-expanded', 'false');
  });

  it('stays open while the mouse is over the explanation', () => {
    renderHint();
    fireEvent.mouseEnter(icon());
    fireEvent.mouseEnter(pop());
    expect(pop()).toBeVisible();
  });

  it('shows on keyboard focus and hides on blur', () => {
    renderHint();
    fireEvent.focus(icon());
    expect(pop()).toBeVisible();
    fireEvent.blur(icon());
    expect(pop()).not.toBeVisible();
  });

  it('stays open after a click until clicked again, blurred or dismissed', () => {
    renderHint();
    fireEvent.click(icon());
    fireEvent.mouseLeave(icon());
    expect(pop()).toBeVisible();
    fireEvent.click(icon());
    expect(pop()).not.toBeVisible();
  });

  it('closes a pinned explanation on blur', () => {
    renderHint();
    fireEvent.click(icon());
    fireEvent.blur(icon());
    expect(pop()).not.toBeVisible();
  });

  it('closes on Escape without letting the key reach global shortcuts', () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    renderHint();
    fireEvent.click(icon());
    fireEvent.keyDown(icon(), { key: 'Escape' });
    expect(pop()).not.toBeVisible();
    fireEvent.keyDown(icon(), { key: 'Delete' });
    expect(onWindowKey).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onWindowKey);
  });

  it('closes on Escape pressed elsewhere without reaching global shortcuts', () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    renderHint();
    fireEvent.mouseEnter(icon());
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(pop()).not.toBeVisible();
    expect(onWindowKey).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onWindowKey);
  });

  it('closes when the pointer goes down elsewhere', () => {
    renderHint();
    fireEvent.click(icon());
    fireEvent.pointerDown(pop());
    expect(pop()).toBeVisible();
    fireEvent.pointerDown(document.body);
    expect(pop()).not.toBeVisible();
  });
});
