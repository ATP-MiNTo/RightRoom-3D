import { useRef, type KeyboardEvent } from 'react';
import { ItemsPanel } from '../objects/ItemsPanel';
import { LibraryPanel } from '../objects/library/LibraryPanel';
import { useUiStore, type PropsTab } from '../store/uiStore';
import { PropertiesPanel } from './PropertiesPanel';

const TABS: { id: PropsTab; label: string }[] = [
  { id: 'properties', label: 'Properties' },
  { id: 'items', label: 'Items' },
];

/**
 * The body of the Properties module: the library (when open) above two tabs, Properties and
 * Items. Only the active tab's panel is mounted. The tab list follows the ARIA pattern: arrows,
 * Home and End move between tabs and activate them, and only the active tab takes Tab.
 */
export function PropsModule({ library }: { library: boolean }) {
  const tab = useUiStore((s) => s.propsTab);
  const setTab = useUiStore((s) => s.setPropsTab);
  const refs = useRef<Record<PropsTab, HTMLButtonElement | null>>({
    properties: null,
    items: null,
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = TABS.findIndex((t) => t.id === tab);
    const moves: Record<string, number> = {
      ArrowRight: (at + 1) % TABS.length,
      ArrowLeft: (at - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    };
    const next = moves[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = TABS[next]!.id;
    setTab(target);
    refs.current[target]?.focus();
  };

  return (
    <>
      {library && <LibraryPanel />}
      <div role="tablist" aria-label="Side panel" className="props-tabs" onKeyDown={onKeyDown}>
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`props-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`props-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            data-testid={`props-tab-${t.id}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {TABS.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`props-panel-${t.id}`}
          aria-labelledby={`props-tab-${t.id}`}
          hidden={tab !== t.id}
        >
          {tab === t.id && (t.id === 'items' ? <ItemsPanel /> : <PropertiesPanel />)}
        </div>
      ))}
    </>
  );
}
