import { useMemo } from 'react';
import { formatClock, fromSiteClock, siteClock, sunMoonDirection } from '@rp/geometry';
import type { Project } from '@rp/schema';
import { setDateTime, setEnvLight, setMood } from '../lights/actions';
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

/**
 * The environment light switch, the time of day, the date and the mood, over the 3D view. The
 * slider previews the sun live through the UI store and commits `site.dateTime` once when
 * released; the date input, the mood buttons and the switch commit on change. While the
 * environment light is off there is no sun, moon or sky, so the time, date and mood are disabled.
 */
export function SkyControls() {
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
    <div className="sky-controls" role="group" aria-label="Sun and mood" data-testid="sky-controls">
      <div className="sky-env">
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
      <div className="field">
        <FieldLabel htmlFor="sky-mood" hint="sky-mood">
          Mood
        </FieldLabel>
        <div className="theme-switch" id="sky-mood" role="group" aria-label="Mood">
          {MOODS.map((m) => (
            <button
              type="button"
              key={m.mood}
              data-testid={`mood-${m.mood}`}
              aria-pressed={mood === m.mood}
              disabled={!envLight}
              title={m.title}
              onClick={() => setMood(m.mood)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
