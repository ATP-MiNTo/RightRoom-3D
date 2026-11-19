import { useProjectStore } from '../store/projectStore';
import { AppVersion } from './AppVersion';
import { QualitySelect } from './LightingMenu';
import { ThemeSwitch } from './ThemeSwitch';
import { ViewportModule } from './ViewportModule';

/**
 * The phone layout: the room in 3D to look at under different light, and nothing to edit. There is
 * no plan, toolbar, Properties window or shortcut. The project is loaded by the app as usual.
 */
export function PhoneShell() {
  const name = useProjectStore((s) => s.project.name);
  return (
    <div className="app phone" data-testid="phone-shell">
      <header className="phone-header">
        <h1 className="phone-name" data-testid="phone-name">
          {name}
        </h1>
        <ThemeSwitch />
        <div className="phone-quality">
          <QualitySelect />
        </div>
      </header>
      <div className="phone-view viewport" data-testid="phone-view">
        <ViewportModule viewOnly />
      </div>
      <div className="phone-bottom">
        <p className="phone-status" role="status">
          View only on phones. Open on a larger screen to edit.
        </p>
        <AppVersion />
      </div>
    </div>
  );
}
