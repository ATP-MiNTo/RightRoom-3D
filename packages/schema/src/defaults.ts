import { newId } from './ids';
import type { CalibrationSettings, Id, Material, Project } from './types';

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

export const DEFAULT_ROUGHNESS = 0.9;

export function createDefaultCalibration(): CalibrationSettings {
  return {
    perspective: {
      corners: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
    },
    scale: {},
    neutralLight: { gain: { r: 1, g: 1, b: 1 }, exposure: 1 },
    evenOut: 0,
    hue: 0,
    saturation: 0,
    seamless: { on: false, blendWidth: 0.1 },
    relief: 0,
  };
}

export function createColorMaterial(
  id: Id,
  name: string,
  hex: string,
  roughness: number = DEFAULT_ROUGHNESS,
): Material {
  return { id, name, source: { kind: 'color', hex }, roughness };
}
