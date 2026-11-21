import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../viewport3d/Viewport', () => ({ default: () => <div data-testid="viewport3d" /> }));

import { useUiStore } from '../store/uiStore';
import { useWalkStore } from '../store/walkStore';
import { CameraSwitch, WalkPad } from './CameraSwitch';
import { ViewportModule } from './ViewportModule';

const ui = () => useUiStore.getState();

beforeEach(() => {
  useUiStore.setState({ cameraMode: 'orbit', armedObject: null, armedLight: null });
});

afterEach(() => useWalkStore.getState().setHold(0));

describe('CameraSwitch', () => {
  it('starts in orbit and shows which camera is on', () => {
    render(<CameraSwitch />);
    expect(screen.getByRole('group', { name: 'Camera' })).toBeInTheDocument();
    expect(screen.getByTestId('camera-orbit')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('camera-top')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('camera-walk')).toHaveAttribute('aria-pressed', 'false');
  });

  it('switches the camera without touching the project or local storage', () => {
    render(<CameraSwitch />);
    const stored = { ...localStorage };
    fireEvent.click(screen.getByTestId('camera-top'));
    expect(ui().cameraMode).toBe('top');
    expect(screen.getByTestId('camera-top')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('camera-orbit')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByTestId('camera-walk'));
    expect(ui().cameraMode).toBe('walk');
    expect({ ...localStorage }).toEqual(stored);
  });

  it('disarms a 3D move when walking, but not for the top view', () => {
    render(<CameraSwitch />);
    act(() => ui().armObject('a'));
    fireEvent.click(screen.getByTestId('camera-top'));
    expect(ui().armedObject).toBe('a');
    fireEvent.click(screen.getByTestId('camera-walk'));
    expect(ui().armedObject).toBeNull();
    act(() => ui().armLight('l'));
    act(() => ui().setCameraMode('walk'));
    expect(ui().armedLight).toBeNull();
  });
});

describe('WalkPad', () => {
  it('walks forward or back only while a button is held', () => {
    const { unmount } = render(<WalkPad />);
    const forward = screen.getByRole('button', { name: 'Walk forward' });
    const back = screen.getByRole('button', { name: 'Walk back' });
    fireEvent.pointerDown(forward, { pointerId: 1 });
    expect(useWalkStore.getState().hold).toBe(1);
    expect(forward).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerUp(forward, { pointerId: 1 });
    expect(useWalkStore.getState().hold).toBe(0);
    fireEvent.pointerDown(back, { pointerId: 1 });
    expect(useWalkStore.getState().hold).toBe(-1);
    // letting go of the other button changes nothing
    fireEvent.pointerUp(forward, { pointerId: 1 });
    expect(useWalkStore.getState().hold).toBe(-1);
    fireEvent.pointerCancel(back, { pointerId: 1 });
    expect(useWalkStore.getState().hold).toBe(0);
    fireEvent.pointerDown(back, { pointerId: 1 });
    unmount();
    expect(useWalkStore.getState().hold).toBe(0);
  });
});

describe('ViewportModule', () => {
  it('puts the camera switch beside the door swing toggle, and the walk buttons up while walking', async () => {
    render(<ViewportModule />);
    await screen.findByTestId('viewport3d');
    expect(screen.getByTestId('camera-switch').parentElement).toBe(
      screen.getByTestId('door-swings-toggle').parentElement,
    );
    expect(screen.queryByTestId('walk-pad')).toBeNull();
    fireEvent.click(screen.getByTestId('camera-walk'));
    expect(screen.getByTestId('walk-pad')).toBeInTheDocument();
    expect(screen.getByTestId('walk-hint')).toHaveTextContent(/W A S D/);
    fireEvent.click(screen.getByTestId('camera-orbit'));
    expect(screen.queryByTestId('walk-pad')).toBeNull();
    expect(screen.queryByTestId('walk-hint')).toBeNull();
  });

  it('keeps the camera switch on the view-only phone view', async () => {
    render(<ViewportModule viewOnly />);
    await screen.findByTestId('viewport3d');
    expect(screen.getByTestId('camera-switch')).toBeInTheDocument();
    expect(screen.queryByTestId('door-swings-toggle')).toBeNull();
    fireEvent.click(screen.getByTestId('camera-walk'));
    expect(screen.getByTestId('walk-pad')).toBeInTheDocument();
    expect(screen.getByTestId('walk-hint')).toHaveTextContent(
      'Drag to look, hold an arrow to walk',
    );
  });
});
