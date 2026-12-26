import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ExportKind } from './ExportDialog';
import { HoverMenu, useCloseMenu } from './HoverMenu';
import { ExportIcon } from './icons';

/** The dialog and every export module load only when an export is chosen. */
const ExportDialog = lazy(() => import('./ExportDialog'));

function Items({ onPick }: { onPick: (kind: ExportKind) => void }) {
  const close = useCloseMenu();
  const pick = (kind: ExportKind) => () => {
    onPick(kind);
    close();
  };
  return (
    <div className="menu-list" role="group" aria-label="Export">
      <button type="button" data-testid="export-plan" onClick={pick('plan')}>
        Export plan
      </button>
      <button type="button" data-testid="export-view" onClick={pick('view')}>
        Export view
      </button>
    </div>
  );
}

/**
 * The toolbar's Export menu in the Project group: Export plan (PNG or PDF of the 2D plan) and
 * Export view (a PNG of the 3D view). Each opens the export dialog, which lives outside the
 * toolbar's markup. Desktop only, like the toolbar.
 */
export function ExportMenu() {
  const [open, setOpen] = useState<ExportKind | null>(null);
  return (
    <>
      <HoverMenu
        label={
          <>
            <ExportIcon />
            Export
          </>
        }
        buttonTitle="Export the plan or the 3D view as an image"
        buttonTestId="export-menu"
        panelLabel="Export"
        panelTestId="export-menu-panel"
      >
        <Items onPick={setOpen} />
      </HoverMenu>
      {open &&
        createPortal(
          <Suspense fallback={null}>
            <ExportDialog key={open} kind={open} onClose={() => setOpen(null)} />
          </Suspense>,
          document.body,
        )}
    </>
  );
}
