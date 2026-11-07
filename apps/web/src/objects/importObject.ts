import type { Id, Part } from '@rp/schema';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { newObjectFrom } from './presets';
import { hasRooms, roomAt } from './actions';
import { defaultPlacement } from './defaultPlacement';

/** Places an imported single-part object in the middle of the first room. */
export function addImported(name: string, template: Omit<Part, 'id' | 'objectId'>): Id | null {
  const s = useProjectStore.getState();
  const at = defaultPlacement();
  if (!hasRooms(s.project)) {
    useUiStore.getState().setMessage('Draw a room first, then import models into it');
    return null;
  }
  const room = roomAt(s.project, s.derived, at.x, at.z);
  const { object, parts } = newObjectFrom(name, 'furniture', [template], {
    ...room,
    position: { x: at.x, y: 0, z: at.z },
  });
  s.commit('Import model', (d) => {
    d.objects[object.id] = object;
    for (const p of parts) d.parts[p.id] = p;
  });
  return object.id;
}
