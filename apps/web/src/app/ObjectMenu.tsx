import { useRef } from 'react';
import { ImportGlb } from '../objects/ImportGlb';
import { addPreset } from '../objects/actions';
import { defaultPlacement } from '../objects/defaultPlacement';
import { PRESET_LABELS, type PresetId } from '../objects/presets';
import { useUiStore } from '../store/uiStore';
import { HoverMenu, useCloseMenu } from './HoverMenu';
import { ObjectIcon } from './icons';

const PRESETS: PresetId[] = ['box', 'cylinder', 'lshape', 'panel', 'wedge', 'cabinet', 'shelf'];

function Items({ onImport, onLibrary }: { onImport: () => void; onLibrary: () => void }) {
  const close = useCloseMenu();
  const then = (fn: () => void) => () => {
    fn();
    close();
  };
  const add = (preset: PresetId) => {
    const at = defaultPlacement();
    const id = addPreset(preset, at.x, at.z);
    if (id) useUiStore.getState().select('object', [id]);
  };
  return (
    <div className="menu-list" role="group" aria-label="Add object">
      {PRESETS.map((p) => (
        <button type="button" key={p} data-testid={`add-${p}`} onClick={then(() => add(p))}>
          {PRESET_LABELS[p]}
        </button>
      ))}
      <button type="button" data-testid="import-glb" onClick={then(onImport)}>
        Import GLB
      </button>
      <button type="button" data-testid="open-library" onClick={then(onLibrary)}>
        Library
      </button>
    </div>
  );
}

/**
 * One toolbar menu for everything that adds an object: the presets, a GLB import and the Library.
 * The import's file input and dialog stay mounted here, because the menu's items only exist while
 * it is open.
 */
export function ObjectMenu({ onLibrary }: { onLibrary: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <HoverMenu
        label={
          <>
            <ObjectIcon className="compact-only" />
            <span className="compact-label">Object</span>
          </>
        }
        buttonTitle="Add an object"
        buttonTestId="object-menu"
        panelLabel="Objects"
        panelTestId="object-menu-panel"
      >
        <Items onImport={() => file.current?.click()} onLibrary={onLibrary} />
      </HoverMenu>
      <ImportGlb inputRef={file} />
    </>
  );
}
