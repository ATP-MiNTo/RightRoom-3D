import { useThree } from '@react-three/fiber';
import { memo, useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  BoxGeometry,
  EdgesGeometry,
  MathUtils,
  type MeshStandardMaterial,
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
import { partGeometry } from './partGeometry';
import { textureCache } from './textureCache';

/** Live three.js groups by object id, so tests and tools can measure rendered bounds. */
export const objectGroups = new Map<Id, Object3D>();

/** What a part with no (or a deleted) material looks like. */
export const DEFAULT_PART_COLOUR = '#b9a58a';
export const DEFAULT_PART_ROUGHNESS = 0.7;

const PartMesh = memo(function PartMesh({
  id,
  highlight,
  ghost = false,
}: {
  id: Id;
  highlight: Highlight;
  ghost?: boolean;
}) {
  const part = usePart(id);
  const material = useMaterial(part?.materialId);
  const invalidate = useThree((s) => s.invalidate);
  // re-render when textures load or are disposed, then ask for a frame
  useSyncExternalStore(textureCache.subscribe, textureCache.getVersion);
  const textures = textureCache.get(material);
  useEffect(() => invalidate());
  const shapeKey = part ? JSON.stringify(part.shape) : '';
  const geometry = useMemo(
    () => (part ? partGeometry(part.shape) : null),
    // the shape key stands in for the shape object, which changes identity on unrelated edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shapeKey],
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!part) return null;
  const { position: p, rotation: r } = part;
  const ghostRef = (m: MeshStandardMaterial | null) => {
    if (!m) return;
    makeGhost(m);
    return () => releaseGhost(m);
  };
  return (
    <group
      position={[toMetres(p.x), toMetres(p.y), toMetres(p.z)]}
      rotation={[MathUtils.degToRad(r.x), MathUtils.degToRad(r.y), MathUtils.degToRad(r.z)]}
    >
      {part.shape.kind === 'mesh' ? (
        <GlbPart assetId={part.shape.assetId} size={part.shape.size} ghost={ghost} />
      ) : (
        geometry && (
          <mesh
            geometry={geometry}
            castShadow={!ghost}
            receiveShadow={!ghost}
            {...(ghost ? { raycast: noRaycast, renderOrder: GHOST_RENDER_ORDER } : {})}
          >
            <meshStandardMaterial
              // a texture appearing changes the shader, so remount instead of patching
              key={textures ? 'textured' : 'flat'}
              ref={ghost ? ghostRef : undefined}
              map={textures?.map ?? null}
              normalMap={textures?.normalMap ?? null}
              color={
                textures ? '#ffffff' : material ? materialColorHex(material) : DEFAULT_PART_COLOUR
              }
              roughness={material ? material.roughness : DEFAULT_PART_ROUGHNESS}
              emissive={highlight ? HIGHLIGHT_COLOURS[highlight] : '#000000'}
              emissiveIntensity={HIGHLIGHT_EMISSIVE[highlight]}
              userData={{ [SELECTION_TINT]: highlight !== 0 }}
            />
          </mesh>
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
  const invalidate = useThree((s) => s.invalidate);
  const groupId = obj?.groupId;
  const highlight = useUiStore((s) => highlightOf(s, id, groupId));
  useEffect(() => () => void objectGroups.delete(id), [id]);
  useEffect(() => invalidate());
  if (!obj || obj.hidden) return null;
  const pos = preview ?? obj.position;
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
          <PartMesh key={pid} id={pid} highlight={highlight} />
        ))}
        {highlight !== 0 && <Outline id={id} highlight={highlight} />}
      </group>
    </group>
  );
});

/** A compare ghost: the stored pose, no highlight, not in `objectGroups`, so nothing picks it. */
const ObjectGhost = memo(function ObjectGhost({ id }: { id: Id }) {
  const obj = useObject(id);
  const invalidate = useThree((s) => s.invalidate);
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
