import { useProjectStore } from '../store/projectStore';
import { PhoneSidebar } from './PhoneSidebar';
import { ViewportModule } from './ViewportModule';

/**
 * The phone layout: the room in 3D to look at under different light, and nothing to edit. There is
 * no plan, toolbar, Properties window, shortcut or overlay on the view (only the frame guard's
 * notice, when it lowers the quality); the sidebar holds the light settings and the view-only note. The project is loaded by the app as usual.
 */
export function PhoneShell() {
  const name = useProjectStore((s) => s.project.name);
  return (
    <div className="app phone" data-testid="phone-shell">
      <header className="phone-header">
        <PhoneSidebar />
        <h1 className="phone-name" data-testid="phone-name">
          {name}
        </h1>
      </header>
      <div className="phone-view viewport" data-testid="phone-view">
        <ViewportModule viewOnly />
      </div>
    </div>
  );
}
