import { useMemo } from 'react';
import { formatClock, fromSiteClock, siteClock, sunMoonDirection } from '@rp/geometry';
import type { Project } from '@rp/schema';
import { setDateTime, setEnvLight, setMoodPreset } from '../lights/actions';
import { useProjectStore } from '../store/projectStore';
import { useEnvLight } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { SliderField } from './fields';
import { CheckWithHint, FieldLabel, hintIdFor } from './InfoHint';

const MOODS: { mood: Project['environment']['mood']; label: string; title: string }[] = [
  { mood: 'day', label: 'Day', title: 'Full sun and sky light' },
  { mood: 'evening', label: 'Evening', title: 'Dimmed sun and sky light, lamps dominate' },
  {
    mood: 'night',
    label: 'Night',
    title: 'Dim / Night: no sun, only the moon and lamps light a room',
  },
];

/** The Environment light switch; it lives in the toolbar's Lighting menu and the phone sidebar. */
export function EnvLightToggle() {
  const envLight = useEnvLight();
  return (
    <CheckWithHint hint="env-light" label="environment light" controlId="env-light">
      <label className="check">
        <input
          type="checkbox"
          id="env-light"
          aria-describedby={hintIdFor('env-light')}
          data-testid="env-light"
          checked={envLight}
          onChange={(e) => setEnvLight(e.target.checked)}
        />
        Environment light
      </label>
    </CheckWithHint>
  );
}

/**
 * The time of day, the date and the mood, with the body that lights the scene. The slider
 * previews the sun live through the UI store and commits `site.dateTime` once when released; the
 * date input and the mood buttons commit on change. While the environment light is off there is
 * no sun, moon or sky, so they are disabled. Choosing a mood also sets the time to its preset on the site's clock. The Mood row ends with
 * the body that lights the scene, after a bar. It shows in the desktop 3D overlay, in the toolbar's
 * Environment Light menu once folded, and in the phone sidebar.
 */
export function SkyFields() {
  const site = useProjectStore((s) => s.project.site);
  const mood = useProjectStore((s) => s.project.environment.mood);
  const envLight = useEnvLight();
  const preview = useUiStore((s) => s.previewDateTime);
  const shown = preview ?? site.dateTime;
  // the slider and the date follow the stored instant; the preview only moves the sky and the labels
  const clock = useMemo(() => siteClock(site.dateTime, site.lng), [site.dateTime, site.lng]);
  const body = useMemo(() => {
    const pos = sunMoonDirection({ ...site, dateTime: shown });
    return pos && pos.sun.elevation <= 0 && pos.moon.elevation > 0 ? 'Moon' : 'Sun';
  }, [site, shown]);
  if (!clock) return null;
  const at = (date: string, minutes: number) => fromSiteClock(date, minutes, site.lng);
  const setPreview = useUiStore.getState().setPreviewDateTime;

  return (
    <div className="sky-fields" role="group" aria-label="Sun and mood" data-testid="sky-fields">
      <div className="field sky-mood-row">
        <FieldLabel htmlFor="sky-mood" hint="sky-mood">
          Mood
        </FieldLabel>
        <div className="theme-switch segmented" id="sky-mood" role="group" aria-label="Mood">
          {MOODS.map((m) => (
            <button
              type="button"
              key={m.mood}
              data-testid={`mood-${m.mood}`}
              aria-pressed={mood === m.mood}
              disabled={!envLight}
              title={m.title}
              onClick={() => setMoodPreset(m.mood)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <span className="sky-env">
          <span className="sky-sep" aria-hidden="true">
            |
          </span>
          {envLight ? (
            <span className="sky-body" data-testid="sky-body" title="Which body lights the scene">
              {body}
            </span>
          ) : (
            <span
              className="sky-body"
              data-testid="env-light-note"
              title="Turn on Environment light for the sun, moon and sky"
            >
              Fixed light
            </span>
          )}
        </span>
      </div>
      <SliderField
        label="Time"
        hint="time-of-day"
        testId="time-of-day"
        disabled={!envLight}
        min={0}
        max={1435}
        step={5}
        value={clock.minutes}
        format={formatClock}
        onPreview={(m) => setPreview(at(clock.date, m))}
        onEnd={() => setPreview(null)}
        onCommit={(m) => {
          const iso = at(clock.date, m);
          if (iso) setDateTime(iso);
        }}
      />
      <div className="field">
        <FieldLabel htmlFor="sky-date" hint="sky-date">
          Date
        </FieldLabel>
        <input
          id="sky-date"
          type="date"
          aria-describedby={hintIdFor('sky-date')}
          data-testid="sky-date"
          disabled={!envLight}
          value={clock.date}
          onChange={(e) => {
            const iso = e.target.value ? at(e.target.value, clock.minutes) : null;
            if (iso) setDateTime(iso);
          }}
        />
      </div>
    </div>
  );
}

/**
 * The overlay over the desktop 3D view: the sky fields and a button that folds them into the
 * toolbar's Environment Light menu, whose "Show over the 3D view" button brings them back. Folded,
 * nothing is left over the view. The phone has no overlay; its sidebar holds the sky fields.
 */
export function SkyControls() {
  const folded = useUiStore((s) => s.skyFolded);
  const setFolded = useUiStore((s) => s.setSkyFolded);
  if (folded) return null;
  return (
    <div className="sky-controls" data-testid="sky-controls">
      <div className="sky-head">
        <span className="section-title">Sun and mood</span>
        <button
          type="button"
          data-testid="sky-fold"
          aria-label="Fold the sun controls into the toolbar"
          title="Fold into the toolbar (Environment Light menu)"
          onClick={() => setFolded(true)}
        >
          Fold
        </button>
      </div>
      <SkyFields />
    </div>
  );
}
