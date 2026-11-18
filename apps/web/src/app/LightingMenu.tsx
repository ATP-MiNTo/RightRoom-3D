import { useUiStore, type Quality } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { CITIES, cityAt } from '../lights/cities';
import { LIGHT_KIND_LIST } from '../lights/kinds';
import { addLight, setSite } from '../lights/actions';
import { defaultPlacement } from '../objects/defaultPlacement';
import type { LightKind } from '@rp/schema';
import { NumberField } from './fields';
import { HoverMenu, useCloseMenu } from './HoverMenu';
import { FieldLabel, hintIdFor } from './InfoHint';

const QUALITY_NAMES: Record<Quality, string> = {
  1: '1 (fastest)',
  2: '2',
  3: '3',
  4: '4',
  5: '5 (best)',
};

/** The lighting quality level (1 to 5), remembered per device. */
export function QualitySelect() {
  const quality = useUiStore((s) => s.quality);
  return (
    <>
      <FieldLabel htmlFor="quality" hint="quality">
        Quality
      </FieldLabel>
      <select
        id="quality"
        aria-describedby={hintIdFor('quality')}
        data-testid="quality"
        value={quality}
        onChange={(e) => useUiStore.getState().setQuality(Number(e.target.value) as Quality)}
      >
        {([1, 2, 3, 4, 5] as const).map((q) => (
          <option key={q} value={q}>
            {QUALITY_NAMES[q]}
          </option>
        ))}
      </select>
    </>
  );
}

function AddLamps() {
  const close = useCloseMenu();
  const add = (kind: LightKind) => {
    const at = defaultPlacement();
    const id = addLight(kind, at.x, at.z);
    if (id) useUiStore.getState().select('light', [id]);
    close();
  };
  return (
    <div className="lighting-section" role="group" aria-label="Add lamp">
      <h3 className="menu-heading">Add lamp</h3>
      <div className="lamp-buttons">
        {LIGHT_KIND_LIST.map(([kind, label]) => (
          <button
            type="button"
            key={kind}
            data-testid={`add-lamp-${kind}`}
            title={`Add ${label.toLowerCase()}`}
            onClick={() => add(kind)}
          >
            {label.replace(/ lamp$/, '')}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The project's place and north angle, with a short built-in list of cities (no network). */
function SiteFields() {
  const site = useProjectStore((s) => s.project.site);
  const city = cityAt(site.lat, site.lng);
  return (
    <div className="lighting-section" role="group" aria-label="Site">
      <h3 className="menu-heading">Site</h3>
      <div className="field">
        <FieldLabel htmlFor="site-city" hint="site-city">
          Place
        </FieldLabel>
        <select
          id="site-city"
          aria-describedby={hintIdFor('site-city')}
          data-testid="site-city"
          value={city?.name ?? 'custom'}
          onChange={(e) => {
            const c = CITIES.find((x) => x.name === e.target.value);
            if (c) setSite({ lat: c.lat, lng: c.lng });
          }}
        >
          {CITIES.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
          {!city && <option value="custom">Custom</option>}
        </select>
      </div>
      <NumberField
        label="Latitude"
        hint="site-lat"
        testId="site-lat"
        suffix="°"
        value={site.lat}
        onCommit={(lat) => setSite({ lat })}
      />
      <NumberField
        label="Longitude"
        hint="site-lng"
        testId="site-lng"
        suffix="°"
        value={site.lng}
        onCommit={(lng) => setSite({ lng })}
      />
      <NumberField
        label="North"
        hint="site-north"
        testId="site-north"
        suffix="°"
        value={site.northDeg}
        onCommit={(northDeg) => setSite({ northDeg })}
      />
    </div>
  );
}

/** One toolbar menu for everything about light: add a lamp, the quality level and the site. */
export function LightingMenu() {
  return (
    <HoverMenu
      label="Lighting"
      panelLabel="Lighting"
      buttonTestId="lighting-menu"
      panelTestId="lighting-panel"
    >
      <div className="lighting-menu">
        <AddLamps />
        <div className="lighting-section field" role="group" aria-label="Quality">
          <QualitySelect />
        </div>
        <SiteFields />
      </div>
    </HoverMenu>
  );
}
