import { isDoorKind, type OpeningKind } from '@rp/schema';
import { OPENING_KINDS } from '../store/openingKinds';
import { useUiStore } from '../store/uiStore';
import { HoverMenu, useCloseMenu } from './HoverMenu';
import { InfoHint } from './InfoHint';

type Family = 'door' | 'window';

const FAMILIES: Record<Family, { label: string; testId: string }> = {
  door: { label: 'Door', testId: 'door' },
  window: { label: 'Window', testId: 'window' },
};

function Kinds({ family }: { family: Family }) {
  const close = useCloseMenu();
  const current = useUiStore((s) => (s.tool === 'opening' ? s.openingKind : null));
  const choose = (kind: OpeningKind) => {
    const ui = useUiStore.getState();
    ui.setOpeningKind(kind);
    ui.setTool('opening');
    close();
  };
  return (
    <div className="menu-list" role="group" aria-label={`${FAMILIES[family].label} type`}>
      <h3 className="menu-heading">
        {FAMILIES[family].label} type{' '}
        <InfoHint hint="opening-tool-type" label="opening type" suffix={family} />
      </h3>
      {OPENING_KINDS.filter(([k]) => isDoorKind(k) === (family === 'door')).map(([k, label]) => (
        <button
          type="button"
          key={k}
          data-testid={`opening-kind-${k}`}
          aria-pressed={current === k}
          onClick={() => choose(k)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * The toolbar's Door or Window menu: picking a kind sets it and starts the door and window tool.
 * The button reads as pressed while that tool is active with a kind of this family.
 */
export function OpeningMenu({ family }: { family: Family }) {
  const active = useUiStore(
    (s) => s.tool === 'opening' && isDoorKind(s.openingKind) === (family === 'door'),
  );
  const { label, testId } = FAMILIES[family];
  return (
    <HoverMenu
      label={label}
      buttonTitle={`${label} (D)`}
      buttonTestId={`${testId}-menu`}
      buttonClassName={active ? 'active' : ''}
      pressed={active}
      panelLabel={`${label} types`}
      panelTestId={`${testId}-panel`}
    >
      <Kinds family={family} />
    </HoverMenu>
  );
}
