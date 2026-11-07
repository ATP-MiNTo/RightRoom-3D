import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { HINTS } from './hints';
import { HintGroup, InfoHint } from './InfoHint';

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

  it('consumes Escape on a pinned hint, then lets other keys reach the app', () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    renderHint();
    fireEvent.click(icon());
    fireEvent.keyDown(icon(), { key: 'Escape' });
    expect(pop()).not.toBeVisible();
    expect(onWindowKey).not.toHaveBeenCalled();
    fireEvent.keyDown(icon(), { key: 'Delete' });
    expect(onWindowKey).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', onWindowKey);
  });

  it('closes a pinned hint on Escape pressed elsewhere without reaching the app', () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    renderHint();
    fireEvent.click(icon());
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(pop()).not.toBeVisible();
    expect(onWindowKey).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onWindowKey);
  });

  it('lets Escape reach the app when the hint is only hovered', () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    renderHint();
    fireEvent.mouseEnter(icon());
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyDown(icon(), { key: 'Escape' });
    expect(onWindowKey).toHaveBeenCalledTimes(2);
    window.removeEventListener('keydown', onWindowKey);
  });

  it('lets every key through a focused hint except Escape', () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    renderHint();
    fireEvent.focus(icon());
    for (const key of ['Delete', 'r', 'z']) fireEvent.keyDown(icon(), { key });
    expect(onWindowKey).toHaveBeenCalledTimes(3);
    window.removeEventListener('keydown', onWindowKey);
  });

  it('closes only the focused hint on Escape when another is hovered', () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    render(
      <>
        <InfoHint hint="wall-thickness" label="first" />
        <InfoHint hint="wall-offset" label="second" />
      </>,
    );
    const first = screen.getByRole('button', { name: 'About first' });
    const second = screen.getByRole('button', { name: 'About second' });
    const popOf = (b: HTMLElement) => document.getElementById(b.getAttribute('aria-describedby')!)!;
    fireEvent.focus(first);
    fireEvent.mouseEnter(second);
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(popOf(first)).not.toBeVisible();
    expect(popOf(second)).toBeVisible();
    expect(onWindowKey).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onWindowKey);
  });

  it('keeps a pinned hint open when the press goes down inside it and the icon blurs', () => {
    renderHint();
    fireEvent.click(icon());
    fireEvent.pointerDown(pop());
    fireEvent.blur(icon());
    expect(pop()).toBeVisible();
    fireEvent.pointerUp(pop());
    fireEvent.blur(icon());
    expect(pop()).not.toBeVisible();
  });

  it('closes when the pointer goes down elsewhere', () => {
    renderHint();
    fireEvent.click(icon());
    fireEvent.pointerDown(pop());
    expect(pop()).toBeVisible();
    fireEvent.pointerDown(document.body);
    expect(pop()).not.toBeVisible();
  });

  it('names a hint group by its title alone', () => {
    render(
      <HintGroup title="Left face" hint="wall-face-left">
        <p>content</p>
      </HintGroup>,
    );
    expect(screen.getByRole('group', { name: 'Left face' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'About Left face' })).toBeInTheDocument();
  });
});
