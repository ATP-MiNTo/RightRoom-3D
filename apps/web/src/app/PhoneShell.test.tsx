import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { resetLocated } from './PhoneSidebar';
import { shortcutsInstalled } from './shortcuts';
import { Shell } from './Shell';

const view = vi.hoisted(() => ({ props: [] as { redrawKey: string; editable?: boolean }[] }));

vi.mock('../viewport3d/Viewport', () => ({
  default: (p: { redrawKey: string; editable?: boolean }) => {
    view.props.push(p);
    return <div data-testid="mock-view" />;
  },
}));
vi.mock('../plan2d/PlanView', () => ({ cancelAllTools: () => false, PlanView: () => null }));
vi.mock('../maker/MakerView', () => ({ default: () => null }));

let phone = true;
beforeEach(() => {
  phone = true;
  resetLocated();
  view.props = [];
  localStorage.clear();
  useProjectStore.getState().loadProject(createEmptyProject('Attic'));
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: query.includes('max-width: 767px') ? phone : false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('phone shell', () => {
  it('shows the bare 3D view with a menu button: no overlay, no status row', async () => {
    render(<Shell />);
    await screen.findByTestId('mock-view');
    expect(screen.getByTestId('phone-name')).toHaveTextContent('Attic');
    expect(screen.getByTestId('phone-menu')).toBeInTheDocument();
    for (const id of [
      'sky-controls',
      'sky-fold',
      'sky-restore',
      'sky-fields',
      'time-of-day',
      'env-light',
      'theme-select',
      'quality',
      'phone-drawer',
      'app-version',
    ])
      expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryByText(/View only on phones/)).toBeNull();
  });

  it('holds the light, sun controls, theme, L.Quality and site in a sidebar', async () => {
    render(<Shell />);
    await screen.findByTestId('mock-view');
    const menu = screen.getByTestId('phone-menu');
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    expect(menu).toHaveAttribute('aria-controls', screen.getByTestId('phone-drawer').id);
    const drawer = screen.getByTestId('phone-drawer');
    expect(screen.getByTestId('phone-drawer-close')).toHaveFocus();
    expect(within(drawer).getByText('L.Quality')).toBeInTheDocument();
    expect(within(drawer).queryByText('Quality')).toBeNull();

    // the order: environment light, mood, time, date, theme, L.Quality, site, then the note
    const order = [
      'env-light',
      'mood-day',
      'time-of-day',
      'sky-date',
      'theme-select',
      'quality',
      'site-summary',
      'app-version',
    ].map((id) => within(drawer).getByTestId(id));
    for (let i = 1; i < order.length; i++)
      expect(order[i - 1]!.compareDocumentPosition(order[i]!)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    // the Sun label sits on the Mood row, not above it
    const mood = within(drawer).getByTestId('mood-day').closest('.sky-mood-row')!;
    expect(mood).toContainElement(within(drawer).getByTestId('env-light-note'));

    expect(screen.getByTestId('time-of-day')).toBeDisabled();
    fireEvent.click(screen.getByTestId('env-light'));
    expect(useProjectStore.getState().project.environment.envLight).toBe(true);
    expect(screen.getByTestId('time-of-day')).toBeEnabled();
    expect(screen.getByTestId('sky-body')).toHaveTextContent(/^(Sun|Moon)$/);
    fireEvent.click(screen.getByTestId('mood-night'));
    expect(useProjectStore.getState().project.environment.mood).toBe('night');
    fireEvent.click(screen.getByTestId('theme-dark'));
    expect(useUiStore.getState().themePref).toBe('dark');
    fireEvent.change(screen.getByTestId('quality'), { target: { value: '2' } });
    expect(useUiStore.getState().quality).toBe(2);
  });

  it('ends with the view-only note and the app version', async () => {
    render(<Shell />);
    await screen.findByTestId('mock-view');
    fireEvent.click(screen.getByTestId('phone-menu'));
    const drawer = screen.getByTestId('phone-drawer');
    expect(within(drawer).getByText(/View only on phones. Open on a larger screen to edit./)).toBe(
      drawer.querySelector('.phone-drawer-foot > p'),
    );
    expect(within(drawer).getByTestId('app-version')).toHaveTextContent(
      `v${readFileSync(join(import.meta.dirname, '../../../../VERSION'), 'utf8').trim()}`,
    );
    expect(drawer.querySelector('.phone-drawer-foot')).toBe(drawer.lastElementChild);
  });

  it('closes the sidebar with its Settings header, a tap outside and Escape, and returns focus', async () => {
    render(<Shell />);
    await screen.findByTestId('mock-view');
    const menu = screen.getByTestId('phone-menu');
    const open = () => fireEvent.click(menu);
    open();
    const head = screen.getByTestId('phone-drawer-close');
    expect(head).toHaveAccessibleName('Settings, close menu');
    expect(head).toHaveTextContent('Settings');
    // the header is the only way to close by button: there is no separate Close button
    expect(screen.queryByRole('button', { name: /^Close$/ })).toBeNull();
    fireEvent.click(head);
    expect(screen.queryByTestId('phone-drawer')).toBeNull();
    expect(menu).toHaveFocus();
    open();
    fireEvent.click(screen.getByTestId('phone-backdrop'));
    expect(screen.queryByTestId('phone-drawer')).toBeNull();
    open();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('phone-drawer')).toBeNull();
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    expect(menu).toHaveFocus();
  });

  const geo = (impl: unknown) => vi.stubGlobal('navigator', { geolocation: impl });

  it('shows the site in use in the sidebar', async () => {
    render(<Shell />);
    await screen.findByTestId('mock-view');
    fireEvent.click(screen.getByTestId('phone-menu'));
    expect(screen.getByTestId('site-summary')).toHaveTextContent('Site: Bangkok');
    act(() => {
      useProjectStore.getState().commit('t', (d) => {
        d.site.lat = 10;
        d.site.lng = 20;
      });
    });
    expect(screen.getByTestId('site-summary')).toHaveTextContent('Custom site (10.00, 20.00)');
  });

  it('picks the nearest preset site on the first open only', async () => {
    const get = vi.fn((ok: (p: unknown) => void) => ok({ coords: { latitude: 51, longitude: 0 } }));
    geo({ getCurrentPosition: get });
    render(<Shell />);
    await screen.findByTestId('mock-view');
    fireEvent.click(screen.getByTestId('phone-menu'));
    await waitFor(() => expect(useProjectStore.getState().project.site.lat).toBe(51.5074));
    expect(screen.getByTestId('site-summary')).toHaveTextContent('London');
    // the stored project holds the preset only, and a second open does not ask again
    fireEvent.click(screen.getByTestId('phone-drawer-close'));
    fireEvent.click(screen.getByTestId('phone-menu'));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('changes nothing when the position is denied, and still opens', async () => {
    geo({ getCurrentPosition: (_ok: unknown, no: () => void) => no() });
    render(<Shell />);
    await screen.findByTestId('mock-view');
    const before = useProjectStore.getState().project.site;
    fireEvent.click(screen.getByTestId('phone-menu'));
    await Promise.resolve();
    expect(useProjectStore.getState().project.site).toEqual(before);
    expect(screen.getByTestId('phone-drawer')).toBeInTheDocument();
  });

  it('has no editing UI and no shortcuts, and the view cannot move anything', async () => {
    render(<Shell />);
    await screen.findByTestId('mock-view');
    for (const id of [
      'tool-select',
      'tool-wall',
      'open-projects',
      'undo',
      'lighting-menu',
      'door-swings-toggle',
      'panel',
      'module-plan',
      'move3d-hint',
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(shortcutsInstalled()).toBe(false);
    expect(view.props.at(-1)).toMatchObject({ editable: false });
  });

  it('shows the desktop shell when the phone query does not match', async () => {
    phone = false;
    render(<Shell />);
    await screen.findByTestId('mock-view');
    expect(screen.queryByTestId('phone-shell')).toBeNull();
    expect(screen.getByTestId('tool-wall')).toBeInTheDocument();
    expect(shortcutsInstalled()).toBe(true);
  });
});
