import { memo, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useThree } from '@react-three/fiber';
import {
  BoxGeometry,
  EdgesGeometry,
  MathUtils,
  MeshStandardMaterial,
  type Mesh,
  type Object3D,
} from 'three';
import type { Id } from '@rp/schema';
import { toMetres } from '@rp/units';
import { unionBox } from '../objects/partBox';
import { useDragStore } from '../store/dragStore';
import { materialColorHex, useMaterial } from '../store/materialStore';
import { useProjectStore } from '../store/projectStore';
import { useObject, usePart } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { useObjectView } from '../store/variants';
import { GHOST_RENDER_ORDER, ghostObjects, makeGhost, noRaycast, releaseGhost } from './ghost';
import { GlbPart } from './GlbPart';
import { CAPTURE_HIDE, SELECTION_TINT } from './ViewCapture';
import { HIGHLIGHT_COLOURS, HIGHLIGHT_EMISSIVE, highlightOf, type Highlight } from './highlight';
import { mirrorScale, objectEuler } from './objectTransform';
import { batchingOn, partBatches } from './partBatches';
import {
  NO_GEOMETRY,
  materialFor,
  partGeometries,
  partMaterials,
  shapeKey,
  type PartLook,
} from './partCache';
import { textureCache } from './textureCache';
import { useSceneInvalidate } from './ShadowCache';

/** Live three.js groups by object id, so tests and tools can measure rendered bounds. */
export const objectGroups = new Map<Id, Object3D>();

/** What a part with no (or a deleted) material looks like. */
export const DEFAULT_PART_COLOUR = '#b9a58a';
export const DEFAULT_PART_ROUGHNESS = 0.7;

/** Holds a shared cache entry while the component uses it. */
function useHeld<T>(
  cache: { retain(key: string, v: T): void; release(key: string, v: T): void },
  key: string | null,
  value: T | null,
): void {
  useEffect(() => {
    if (key === null || value === null) return;
    cache.retain(key, value);
    return () => cache.release(key, value);
  }, [cache, key, value]);
}

function disposeOwn(m: MeshStandardMaterial): void {
  releaseGhost(m);
  m.dispose();
}

/** Writes a look and the highlight tint into a part's own material. */
function styleOwn(m: MeshStandardMaterial, look: PartLook, highlight: Highlight): void {
  m.color.set(look.color);
  m.roughness = look.roughness;
  m.map = look.map;
  m.normalMap = look.normalMap;
  m.emissive.set(highlight ? HIGHLIGHT_COLOURS[highlight] : '#000000');
  m.emissiveIntensity = HIGHLIGHT_EMISSIVE[highlight];
  m.userData[SELECTION_TINT] = highlight !== 0;
}

/**
 * A material of the part's own, only while it needs one: highlighted (the emissive tint) or a
 * compare ghost. A texture appearing or going away changes the shader, so it gets a new one.
 */
function useOwnMaterial(
  enabled: boolean,
  ghost: boolean,
  textured: boolean,
): MeshStandardMaterial | null {
  const m = useMemo(
    () => (enabled ? new MeshStandardMaterial({ name: textured ? 'textured' : 'flat' }) : null),
    [enabled, textured],
  );
  useLayoutEffect(() => {
    if (!m) return;
    if (ghost) makeGhost(m);
    return () => disposeOwn(m);
  }, [m, ghost]);
  return m;
}

/**
 * One part. Its geometry comes from the shared cache (one per distinct shape). Plain parts use a
 * shared material (one per look) and, while their object is `batched`, are drawn by the part
 * batches: the part's own mesh stays in the scene, hidden, as the proxy that places the instance
 * and that picking and measuring see. A highlighted part or a ghost draws itself with its own
 * material.
 */
const PartMesh = memo(function PartMesh({
  id,
  highlight,
  ghost = false,
  batched = false,
}: {
  id: Id;
  highlight: Highlight;
  ghost?: boolean;
  batched?: boolean;
}) {
  const part = usePart(id);
  const material = useMaterial(part?.materialId);
  const invalidate = useSceneInvalidate();
  const redraw = useThree((s) => s.invalidate);
  // re-render when textures load or are disposed, then ask for a frame
  useSyncExternalStore(textureCache.subscribe, textureCache.getVersion);
  const textures = textureCache.get(material);
  const shape = part?.shape;
  const key = shape && shape.kind !== 'mesh' ? shapeKey(shape) : null;
  const cached = key ? partGeometries.get(key) : null;
  useHeld(partGeometries, key, cached);
  const geometry = cached === NO_GEOMETRY ? null : cached;

  const color = textures ? '#ffffff' : material ? materialColorHex(material) : DEFAULT_PART_COLOUR;
  const roughness = material ? material.roughness : DEFAULT_PART_ROUGHNESS;
  const map = textures?.map ?? null;
  const normalMap = textures?.normalMap ?? null;
  const plain = !ghost && highlight === 0;
  const shared = plain && key ? materialFor({ color, roughness, map, normalMap }) : null;
  useHeld(partMaterials, shared?.key ?? null, shared?.material ?? null);
  const own = useOwnMaterial(!plain && key !== null, ghost, textures !== null);
  useLayoutEffect(() => {
    if (own) styleOwn(own, { color, roughness, map, normalMap }, highlight);
  }, [own, color, roughness, map, normalMap, highlight]);

  const meshRef = useRef<Mesh>(null);
  const draws = batched && shared !== null && geometry !== null;
  const sharedKey = shared?.key;
  useLayoutEffect(() => {
    const proxy = meshRef.current;
    if (!draws || !proxy || !shared || !geometry || !key) return;
    partBatches.add(id, {
      proxy,
      geometryKey: key,
      geometry,
      materialKey: shared.key,
      material: shared.material,
    });
    return () => partBatches.remove(id);
    // the material key stands in for the shared material it names
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draws, id, key, geometry, sharedKey]);
  // the part moved or changed: its batch places it again, and the view and shadows redraw
  useEffect(() => {
    partBatches.touch([id]);
    invalidate();
  }, [id, part, invalidate]);
  // only how it is drawn changed (material, highlight, batched or not): the shadows stay
  useEffect(() => {
    partBatches.touch([id]);
    redraw();
  }, [id, own, shared?.key, draws, redraw]);

  if (!part) return null;
  const { position: p, rotation: r } = part;
  return (
    <group
      position={[toMetres(p.x), toMetres(p.y), toMetres(p.z)]}
      rotation={[MathUtils.degToRad(r.x), MathUtils.degToRad(r.y), MathUtils.degToRad(r.z)]}
    >
      {part.shape.kind === 'mesh' ? (
        <GlbPart assetId={part.shape.assetId} size={part.shape.size} ghost={ghost} />
      ) : (
        geometry &&
        (shared || own) && (
          <mesh
            ref={meshRef}
            geometry={geometry}
            material={shared?.material ?? own!}
            // geometry and materials are owned by the caches and useOwnMaterial, not by React
            dispose={null}
            visible={!draws}
            castShadow={!ghost}
            receiveShadow={!ghost}
            {...(ghost ? { raycast: noRaycast, renderOrder: GHOST_RENDER_ORDER } : {})}
          />
        )
      )}
    </group>
  );
});

/** Outline of an object's box in its own space, drawn for selected and armed objects. */
function Outline({ id, highlight }: { id: Id; highlight: 1 | 2 }) {
  // a string, so a change to anything but the box does not re-render
  const key = useProjectStore((s) => {
    const o = s.project.objects[id];
    const u = o
      ? unionBox(o.partIds.flatMap((p) => (s.project.parts[p] ? [s.project.parts[p]] : [])))
      : null;
    return u
      ? [
          (u.x.min + u.x.max) / 2,
          (u.y.min + u.y.max) / 2,
          (u.z.min + u.z.max) / 2,
          u.x.max - u.x.min,
          u.y.max - u.y.min,
          u.z.max - u.z.min,
        ].join(',')
      : '';
  });
  const geometry = useMemo(() => {
    if (!key) return null;
    const [, , , w, h, d] = key.split(',').map((n) => toMetres(Number(n)));
    const box = new BoxGeometry(w, h, d);
    const edges = new EdgesGeometry(box);
    box.dispose();
    return edges;
  }, [key]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  const [cx, cy, cz] = key.split(',').map((n) => toMetres(Number(n)));
  return (
    // an overlay: ambient occlusion (quality 3 and up) must not darken it, and a screenshot leaves it out
    <lineSegments
      geometry={geometry}
      position={[cx!, cy!, cz!]}
      raycast={() => undefined}
      userData={{ cannotReceiveAO: true, [CAPTURE_HIDE]: true }}
    >
      <lineBasicMaterial color={HIGHLIGHT_COLOURS[highlight]} />
    </lineSegments>
  );
}

/**
 * One object by id, in its room's active design (or in no room): `ObjectBody`. With `ghost` it
 * draws the object only while it is a compare ghost: see-through, no shadows, never picked.
 */
export const ObjectMesh = memo(function ObjectMesh({
  id,
  ghost = false,
}: {
  id: Id;
  ghost?: boolean;
}) {
  const view = useObjectView(id);
  if (view !== (ghost ? 'ghost' : 'shown')) return null;
  return ghost ? <ObjectGhost id={id} /> : <ObjectBody id={id} />;
});

/** Subscribes to one object by id; dragging reads the transient preview position instead. */
const ObjectBody = memo(function ObjectBody({ id }: { id: Id }) {
  const obj = useObject(id);
  const preview = useDragStore((s) => s.objectPositions[id]);
  const invalidate = useSceneInvalidate();
  const redraw = useThree((s) => s.invalidate);
  const groupId = obj?.groupId;
  const highlight = useUiStore((s) => highlightOf(s, id, groupId));
  useEffect(() => () => void objectGroups.delete(id), [id]);
  // the object moved or changed: its batched parts are placed again, and view and shadows redraw
  useEffect(() => {
    if (obj) partBatches.touch(obj.partIds);
    invalidate();
  }, [obj, preview, invalidate]);
  // a highlight casts nothing new: a selected object draws itself where its batch drew it
  useEffect(() => redraw(), [highlight, redraw]);
  if (!obj || obj.hidden) return null;
  const pos = preview ?? obj.position;
  // a selected, dragged or mirrored object draws its own meshes (a mirror flips the winding,
  // which one instanced draw cannot do per instance)
  const batched = batchingOn() && highlight === 0 && !preview && obj.mirrorX !== true;
  return (
    <group
      ref={(g) => {
        if (g) objectGroups.set(id, g);
      }}
      position={[toMetres(pos.x), toMetres(pos.y), toMetres(pos.z)]}
      rotation={objectEuler(obj.rotation, obj.mirrorX === true)}
    >
      <group scale={mirrorScale(obj.mirrorX === true)}>
        {obj.partIds.map((pid) => (
          <PartMesh key={pid} id={pid} highlight={highlight} batched={batched} />
        ))}
        {highlight !== 0 && <Outline id={id} highlight={highlight} />}
      </group>
    </group>
  );
});

/** A compare ghost: the stored pose, no highlight, not in `objectGroups`, so nothing picks it. */
const ObjectGhost = memo(function ObjectGhost({ id }: { id: Id }) {
  const obj = useObject(id);
  const invalidate = useSceneInvalidate();
  useEffect(() => {
    invalidate();
    return () => invalidate();
  });
  useEffect(() => () => void ghostObjects.delete(id), [id]);
  if (!obj || obj.hidden) return null;
  const pos = obj.position;
  return (
    <group
      ref={(g) => {
        if (g) ghostObjects.set(id, g);
      }}
      position={[toMetres(pos.x), toMetres(pos.y), toMetres(pos.z)]}
      rotation={objectEuler(obj.rotation, obj.mirrorX === true)}
    >
      <group scale={mirrorScale(obj.mirrorX === true)}>
        {obj.partIds.map((pid) => (
          <PartMesh key={pid} id={pid} highlight={0} ghost />
        ))}
      </group>
    </group>
  );
});
