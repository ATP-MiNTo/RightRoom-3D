import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { siteClock } from '@rp/geometry';
import { setEnvLight } from '../lights/actions';
import { drawWall } from '../store/actions';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { EnvLightToggle, SkyControls, SkyFields } from './SkyControls';
import { Toolbar } from './Toolbar';

const store = () => useProjectStore.getState();
const site = () => store().project.site;

const BANGKOK_8AM = '2026-03-20T01:00:00.000Z';

beforeEach(() => {
  localStorage.clear();
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({
    message: '',
    quality: 3,
    qualityCap: null,
    guardNotice: null,
    guardOff: false,
    previewDateTime: null,
  });
  useUiStore.getState().clearSelection();
  useDragStore.getState().clear();
});

const drawRoom = () => {
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
};

/** Renders the toolbar and opens its Lighting menu, the one place for lamps, quality and site. */
const openLighting = () => {
  render(
    <Toolbar
      onProjects={() => undefined}
      onLibrary={() => undefined}
      onMaterials={() => undefined}
    />,
  );
  fireEvent.click(screen.getByTestId('lighting-menu'));
};

describe('Toolbar: Lighting menu', () => {
  it('is the only lighting control in the bar until opened', () => {
    render(
      <Toolbar
        onProjects={() => undefined}
        onLibrary={() => undefined}
        onMaterials={() => undefined}
      />,
    );
    expect(screen.getByTestId('lighting-menu')).toHaveTextContent('Lighting');
    expect(screen.queryByTestId('add-lamp-ceiling')).toBeNull();
    expect(screen.queryByTestId('quality')).toBeNull();
    expect(screen.queryByTestId('site-menu')).toBeNull();
    fireEvent.click(screen.getByTestId('lighting-menu'));
    for (const id of [
      'add-lamp-ceiling',
      'env-light',
      'quality',
      'site-city',
      'site-lat',
      'site-lng',
      'site-north',
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it('closes after a lamp is added and stays open while a select is used', () => {
    drawRoom();
    openLighting();
    fireEvent.change(screen.getByTestId('quality'), { target: { value: '4' } });
    expect(screen.getByTestId('lighting-panel')).toBeVisible();
    fireEvent.click(screen.getByTestId('add-lamp-pendant'));
    expect(screen.getByTestId('lighting-panel')).not.toBeVisible();
  });
});

const renderBar = () =>
  render(
    <Toolbar
      onProjects={() => undefined}
      onLibrary={() => undefined}
      onMaterials={() => undefined}
    />,
  );

describe('Environment light placement and folding', () => {
  beforeEach(() => {
    useUiStore.setState({ skyFolded: false });
  });

  it('switches the environment light from the Lighting menu', () => {
    openLighting();
    expect(screen.getByTestId('env-light')).not.toBeChecked();
    fireEvent.click(screen.getByTestId('env-light'));
    expect(store().project.environment.envLight).toBe(true);
  });

  it('keeps the checkbox out of the overlay, which folds', () => {
    render(<SkyControls />);
    expect(screen.queryByTestId('env-light')).toBeNull();
    expect(screen.getByTestId('sky-fold')).toBeInTheDocument();
    expect(screen.getByTestId('time-of-day')).toBeInTheDocument();
  });

  it('folds the overlay into an Environment Light menu and back', () => {
    renderBar();
    render(<SkyControls />);
    expect(screen.queryByTestId('sky-menu')).toBeNull();
    fireEvent.click(screen.getByTestId('sky-fold'));
    expect(useUiStore.getState().skyFolded).toBe(true);
    expect(screen.queryByTestId('sky-controls')).toBeNull();
    expect(screen.queryByTestId('time-of-day')).toBeNull();
    // folded leaves nothing over the view: no restore button, only the toolbar menu
    expect(screen.queryByTestId('sky-restore')).toBeNull();
    expect(screen.queryByText('Sun controls')).toBeNull();
    expect(screen.getByTestId('sky-menu')).toHaveTextContent('Environment Light');
    expect(screen.getByTestId('lighting-menu')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('sky-menu'));
    for (const id of ['time-of-day', 'sky-date', 'mood-day', 'mood-evening', 'mood-night'])
      expect(within(screen.getByTestId('sky-panel')).getByTestId(id)).toBeDisabled();
    fireEvent.click(screen.getByTestId('sky-unfold'));
    expect(useUiStore.getState().skyFolded).toBe(false);
    expect(screen.queryByTestId('sky-menu')).toBeNull();
    expect(screen.getByTestId('sky-controls')).toBeInTheDocument();
  });

  it('shows the Sun or Moon label on the Mood row after a bar, in the overlay and the menu', () => {
    const check = () => {
      const row = screen.getByTestId('mood-day').closest('.sky-mood-row')!;
      expect(row).toContainElement(screen.getByTestId('mood-night'));
      expect(row).toContainElement(screen.getByTestId('env-light-note'));
      expect(row).toHaveTextContent(/Mood.*Day.*Evening.*Night\s*\|\s*Fixed light/);
    };
    const { unmount } = render(<SkyControls />);
    check();
    unmount();
    useUiStore.setState({ skyFolded: true });
    renderBar();
    fireEvent.click(screen.getByTestId('sky-menu'));
    check();
  });
});

describe('Toolbar: Add lamp', () => {
  const toolbar = openLighting;

  it('has one button for each of the seven kinds', () => {
    toolbar();
    const group = screen.getByRole('group', { name: 'Add lamp' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Ceiling', 'Pendant', 'Wall', 'Floor', 'Table', 'Spotlight', 'LED strip']);
  });

  it('adds the lamp in the first room and selects it', () => {
    drawRoom();
    toolbar();
    fireEvent.click(screen.getByTestId('add-lamp-spot'));
    const [id] = Object.keys(store().project.lights);
    expect(store().project.lights[id!]).toMatchObject({ kind: 'spot', on: true });
    expect(useUiStore.getState().selection).toMatchObject({ kind: 'light', ids: [id] });
  });

  it('asks for a room first when there is none', () => {
    toolbar();
    fireEvent.click(screen.getByTestId('add-lamp-ceiling'));
    expect(Object.keys(store().project.lights)).toHaveLength(0);
    expect(useUiStore.getState().message).toMatch(/Draw a room first/);
    expect(useUiStore.getState().selection.kind).toBe('none');
  });
});

describe('Toolbar: quality', () => {
  it('shows the stored level, offers 1 to 5 and saves the choice per device', () => {
    openLighting();
    const select = screen.getByTestId<HTMLSelectElement>('quality');
    expect(select.value).toBe('3');
    expect([...select.options].map((o) => o.value)).toEqual(['1', '2', '3', '4', '5']);
    fireEvent.change(select, { target: { value: '5' } });
    expect(useUiStore.getState().quality).toBe(5);
    expect(localStorage.getItem('rp.quality')).toBe('5');
    expect(screen.getByTestId('hint-quality')).toBeInTheDocument();
  });

  it('keeps showing the chosen level while the guard has lowered it, and a choice clears the cap', () => {
    openLighting();
    const select = screen.getByTestId<HTMLSelectElement>('quality');
    act(() => useUiStore.getState().lowerQuality());
    expect(select.value).toBe('3');
    expect(select.selectedOptions[0]).toHaveTextContent('3 (lowered to 2)');
    expect(localStorage.getItem('rp.quality')).toBeNull();
    fireEvent.change(select, { target: { value: '4' } });
    expect(useUiStore.getState()).toMatchObject({ quality: 4, qualityCap: null });
    expect(select.selectedOptions[0]).toHaveTextContent(/^4$/);
  });
});

describe('Toolbar: Site', () => {
  const open = openLighting;

  it('lists the built-in cities and starts on Bangkok', () => {
    open();
    const city = screen.getByTestId<HTMLSelectElement>('site-city');
    expect(city.value).toBe('Bangkok');
    expect([...city.options].map((o) => o.textContent)).toEqual([
      'Bangkok',
      'Chiang Mai',
      'Phuket',
      'Singapore',
      'London',
      'New York',
      'Tokyo',
      'Sydney',
    ]);
  });

  it('picking a city sets latitude and longitude in one step, keeping the clock time', () => {
    store().commit('t', (d) => {
      d.site.dateTime = BANGKOK_8AM;
    });
    open();
    const rows = store().history.entries.length;
    fireEvent.change(screen.getByTestId('site-city'), { target: { value: 'London' } });
    expect(site()).toMatchObject({ lat: 51.5074, lng: -0.1278 });
    expect(siteClock(site().dateTime, site().lng)).toEqual({ date: '2026-03-20', minutes: 480 });
    expect(store().history.entries.length).toBe(rows + 1);
    expect(screen.getByTestId('site-lat')).toHaveValue('51.5074');
  });

  it('edits latitude, longitude and north, and shows Custom for another place', () => {
    open();
    const commit = (testId: string, value: string) => {
      const el = screen.getByTestId(testId);
      fireEvent.focus(el);
      fireEvent.change(el, { target: { value } });
      fireEvent.keyDown(el, { key: 'Enter' });
    };
    commit('site-lat', '20');
    expect(site().lat).toBe(20);
    expect(screen.getByTestId<HTMLSelectElement>('site-city').value).toBe('custom');
    commit('site-lng', '90');
    expect(site().lng).toBe(90);
    commit('site-north', '45');
    expect(site().northDeg).toBe(45);
  });

  it('refuses a latitude out of range with a message', () => {
    open();
    const el = screen.getByTestId('site-lat');
    fireEvent.focus(el);
    fireEvent.change(el, { target: { value: '120' } });
    fireEvent.keyDown(el, { key: 'Enter' });
    expect(site().lat).toBe(13.7563);
    expect(useUiStore.getState().message).toMatch(/Latitude/);
  });
});

describe('SkyControls', () => {
  // the sky controls are idle while the environment light is off, so most tests turn it on
  beforeEach(() => {
    setEnvLight(true);
  });
  const turnOff = () => {
    act(() => {
      setEnvLight(false);
    });
  };

  const setTime = (iso: string) =>
    store().commit('t', (d) => {
      d.site.dateTime = iso;
    });

  it('shows the site clock for the stored instant, with Sun by day', () => {
    setTime(BANGKOK_8AM);
    render(<SkyFields />);
    expect(screen.getByTestId('time-of-day')).toHaveValue('480');
    expect(screen.getByTestId('time-of-day-value')).toHaveTextContent('08:00');
    expect(screen.getByTestId('sky-date')).toHaveValue('2026-03-20');
    expect(screen.getByTestId('sky-body')).toHaveTextContent('Sun');
  });

  it('steps in 5 minutes over one day', () => {
    render(<SkyFields />);
    const slider = screen.getByTestId('time-of-day');
    expect(slider).toHaveAttribute('step', '5');
    expect(slider).toHaveAttribute('min', '0');
    expect(slider).toHaveAttribute('max', '1435');
  });

  it('scrubbing previews through the UI store and commits site.dateTime once on release', () => {
    setTime(BANGKOK_8AM);
    render(<SkyFields />);
    const rows = store().history.entries.length;
    const slider = screen.getByTestId('time-of-day');
    fireEvent.input(slider, { target: { value: '600' } });
    expect(useUiStore.getState().previewDateTime).toBe('2026-03-20T03:00:00.000Z');
    fireEvent.input(slider, { target: { value: '1020' } });
    expect(useUiStore.getState().previewDateTime).toBe('2026-03-20T10:00:00.000Z');
    expect(screen.getByTestId('time-of-day-value')).toHaveTextContent('17:00');
    // nothing committed yet
    expect(site().dateTime).toBe(BANGKOK_8AM);
    expect(store().history.entries.length).toBe(rows);
    fireEvent.change(slider);
    expect(site().dateTime).toBe('2026-03-20T10:00:00.000Z');
    expect(useUiStore.getState().previewDateTime).toBeNull();
    expect(store().history.entries.length).toBe(rows + 1);
    expect(store().history.entries.at(-1)!.label).toBe('Set date and time');
    store().undo();
    expect(site().dateTime).toBe(BANGKOK_8AM);
  });

  it('shows Moon when only the moon is up', () => {
    // find a Bangkok time in the evening of the date with the sun down and the moon up
    render(<SkyFields />);
    let seen = false;
    for (let m = 1080; m < 1440 && !seen; m += 60) {
      act(() => {
        setTime(`2026-03-20T${String(Math.floor((m - 420) / 60)).padStart(2, '0')}:00:00.000Z`);
      });
      seen = screen.getByTestId('sky-body').textContent === 'Moon';
    }
    expect(seen).toBe(true);
  });

  it('commits a new date at the same clock time', () => {
    setTime(BANGKOK_8AM);
    render(<SkyFields />);
    fireEvent.change(screen.getByTestId('sky-date'), { target: { value: '2026-06-21' } });
    expect(site().dateTime).toBe('2026-06-21T01:00:00.000Z');
  });

  it('shows an Environment light checkbox with a note and idle controls while it is off', () => {
    turnOff();
    render(
      <>
        <EnvLightToggle />
        <SkyFields />
      </>,
    );
    const box = screen.getByTestId<HTMLInputElement>('env-light');
    expect(box.type).toBe('checkbox');
    expect(box.checked).toBe(false);
    expect(screen.getByText('Environment light')).toBeInTheDocument();
    expect(screen.getByTestId('hint-env-light')).toBeInTheDocument();
    expect(screen.getByTestId('env-light-note')).toBeInTheDocument();
    expect(screen.getByTestId('time-of-day')).toBeDisabled();
    expect(screen.getByTestId('sky-date')).toBeDisabled();
    for (const m of ['day', 'evening', 'night'])
      expect(screen.getByTestId(`mood-${m}`)).toBeDisabled();
  });

  it('turns the environment light on and off with one commit each, enabling the sky controls', () => {
    turnOff();
    render(
      <>
        <EnvLightToggle />
        <SkyFields />
      </>,
    );
    const rows = store().history.entries.length;
    fireEvent.click(screen.getByTestId('env-light'));
    expect(store().project.environment.envLight).toBe(true);
    expect(screen.getByTestId('env-light')).toBeChecked();
    expect(screen.queryByTestId('env-light-note')).toBeNull();
    expect(screen.getByTestId('time-of-day')).toBeEnabled();
    expect(screen.getByTestId('sky-date')).toBeEnabled();
    for (const m of ['day', 'evening', 'night'])
      expect(screen.getByTestId(`mood-${m}`)).toBeEnabled();
    expect(store().history.entries.length).toBe(rows + 1);
    expect(store().history.entries.at(-1)!.label).toBe('Set environment light');

    fireEvent.click(screen.getByTestId('env-light'));
    expect(store().project.environment.envLight).toBe(false);
    expect(screen.getByTestId('time-of-day')).toBeDisabled();
    expect(screen.getByTestId('mood-night')).toBeDisabled();
    expect(screen.getByTestId('env-light-note')).toBeInTheDocument();

    // undo brings the checkbox back with it
    act(() => {
      store().undo();
    });
    expect(screen.getByTestId('env-light')).toBeChecked();
  });

  it('ignores clicks on the mood buttons while the environment light is off', () => {
    turnOff();
    render(<SkyFields />);
    const rows = store().history.entries.length;
    fireEvent.click(screen.getByTestId('mood-night'));
    expect(store().project.environment.mood).toBe('day');
    expect(store().history.entries.length).toBe(rows);
  });

  it('lists the mood first, above the time and the date', () => {
    render(<SkyFields />);
    const order = ['mood-day', 'time-of-day', 'sky-date'].map((id) => screen.getByTestId(id));
    expect(order[0]!.compareDocumentPosition(order[1]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(order[1]!.compareDocumentPosition(order[2]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('moves the time to the mood preset on the site clock, and the slider shows it', () => {
    setTime(BANGKOK_8AM);
    render(<SkyFields />);
    fireEvent.click(screen.getByTestId('mood-night'));
    expect(site().dateTime).toBe('2026-03-20T15:00:00.000Z');
    expect(screen.getByTestId('time-of-day')).toHaveValue('1320');
    fireEvent.click(screen.getByTestId('mood-evening'));
    expect(screen.getByTestId('time-of-day')).toHaveValue('1080');
    fireEvent.change(screen.getByTestId('time-of-day'), { target: { value: '600' } });
    fireEvent.pointerUp(screen.getByTestId('time-of-day'));
    expect(store().project.environment.mood).toBe('evening');
  });

  it('switches the mood with one commit each, and marks the current one', () => {
    render(<SkyFields />);
    expect(screen.getByTestId('mood-day')).toHaveAttribute('aria-pressed', 'true');
    const rows = store().history.entries.length;
    fireEvent.click(screen.getByTestId('mood-night'));
    expect(store().project.environment.mood).toBe('night');
    expect(screen.getByTestId('mood-night')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mood-day')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByTestId('mood-evening'));
    expect(store().project.environment.mood).toBe('evening');
    expect(store().history.entries.length).toBe(rows + 2);
    fireEvent.click(screen.getByTestId('mood-evening'));
    expect(store().history.entries.length).toBe(rows + 2);
  });

  it('follows the site when the place changes', () => {
    setTime(BANGKOK_8AM);
    render(<SkyFields />);
    act(() => {
      store().commit('t', (d) => {
        d.site.lng = 0;
      });
    });
    // the same instant reads 01:00 on a UTC+0 clock
    expect(screen.getByTestId('time-of-day-value')).toHaveTextContent('01:00');
  });
});
