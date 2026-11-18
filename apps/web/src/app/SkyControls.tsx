import { useMemo } from 'react';
import { formatClock, fromSiteClock, siteClock, sunMoonDirection } from '@rp/geometry';
import type { Project } from '@rp/schema';
import { setDateTime, setMood } from '../lights/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { SliderField } from './fields';
import { FieldLabel, hintIdFor } from './InfoHint';

const MOODS: { mood: Project['environment']['mood']; label: string; title: string }[] = [
  { mood: 'day', label: 'Day', title: 'Full ambient light' },
  { mood: 'evening', label: 'Evening', title: 'Reduced ambient light, lamps dominate' },
  { mood: 'night', label: 'Night', title: 'Dim / Night: only the moon and lamps light the room' },
];

/**
 * The time of day, the date and the mood, over the 3D view. The slider previews the sun live
 * through the UI store and commits `site.dateTime` once when released; the date input and the
 * mood buttons commit on change.
 */
export function SkyControls() {
  const site = useProjectStore((s) => s.project.site);
  const mood = useProjectStore((s) => s.project.environment.mood);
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
      <SliderField
        label="Time"
        hint="time-of-day"
        testId="time-of-day"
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
      <span className="sky-body" data-testid="sky-body" title="Which body lights the scene">
        {body}
      </span>
      <div className="field">
        <FieldLabel htmlFor="sky-date" hint="sky-date">
          Date
        </FieldLabel>
        <input
          id="sky-date"
          type="date"
          aria-describedby={hintIdFor('sky-date')}
          data-testid="sky-date"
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
