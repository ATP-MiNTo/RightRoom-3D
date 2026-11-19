import { useShallow } from 'zustand/react/shallow';
import type { Id } from '@rp/schema';
import { useProjectStore } from './projectStore';

/** One entity per hook: a change to another entity does not re-render the caller. */
export const useWall = (id: Id) => useProjectStore((s) => s.project.walls[id]);
export const useNode = (id: Id) => useProjectStore((s) => s.project.nodes[id]);
export const useOpening = (id: Id) => useProjectStore((s) => s.project.openings[id]);
export const useCeiling = (id: Id) => useProjectStore((s) => s.project.ceilings[id]);
export const useRoom = (id: Id) => useProjectStore((s) => s.project.rooms[id]);
export const useObject = (id: Id) => useProjectStore((s) => s.project.objects[id]);
export const useLight = (id: Id) => useProjectStore((s) => s.project.lights[id]);
export const usePart = (id: Id) => useProjectStore((s) => s.project.parts[id]);
export const useFootprint = (id: Id) => useProjectStore((s) => s.derived.footprints[id]);
export const useRoomDerived = (id: Id) => useProjectStore((s) => s.derived.rooms[id]);

export const useWallIds = () => useProjectStore(useShallow((s) => Object.keys(s.project.walls)));
export const useOpeningIds = () =>
  useProjectStore(useShallow((s) => Object.keys(s.project.openings)));
export const useCeilingIds = () =>
  useProjectStore(useShallow((s) => Object.keys(s.project.ceilings)));
export const useRoomIds = () => useProjectStore(useShallow((s) => Object.keys(s.project.rooms)));
export const useObjectIds = () =>
  useProjectStore(useShallow((s) => Object.keys(s.project.objects)));
/** Whether the realistic environment light is on (absent in the project means off). */
export const useEnvLight = () => useProjectStore((s) => s.project.environment.envLight ?? false);

export const useLightIds = () => useProjectStore(useShallow((s) => Object.keys(s.project.lights)));
