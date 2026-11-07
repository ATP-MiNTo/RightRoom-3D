import { newId } from './ids';
import type { Project } from './types';

export const DEFAULT_WALL_THICKNESS = 100;
export const DEFAULT_CEILING_HEIGHT = 2700;

export function createEmptyProject(name: string, id: string = newId()): Project {
  const levelId = newId();
  return {
    schemaVersion: 1,
    id,
    name,
    units: 'metric',
    site: { lat: 13.7563, lng: 100.5018, northDeg: 0, dateTime: new Date().toISOString() },
    levels: { [levelId]: { id: levelId, name: 'Level 1', elevation: 0 } },
    nodes: {},
    walls: {},
    rooms: {},
    openings: {},
    ceilings: {},
    variants: {},
    objects: {},
    parts: {},
    lights: {},
    environment: { mood: 'day' },
  };
}
