import { useThree } from '@react-three/fiber';
import { memo, useEffect, useMemo } from 'react';
import { MathUtils, type Object3D } from 'three';
import type { Id } from '@rp/schema';
import { toMetres } from '@rp/units';
import { useDragStore } from '../store/dragStore';
import { useObject, usePart } from '../store/selectors';
import { GlbPart } from './GlbPart';
import { mirrorScale, objectEuler } from './objectTransform';
import { partGeometry } from './partGeometry';

/** Live three.js groups by object id, so tests and tools can measure rendered bounds. */
export const objectGroups = new Map<Id, Object3D>();

const PartMesh = memo(function PartMesh({ id }: { id: Id }) {
  const part = usePart(id);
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
  return (
    <group
      position={[toMetres(p.x), toMetres(p.y), toMetres(p.z)]}
      rotation={[MathUtils.degToRad(r.x), MathUtils.degToRad(r.y), MathUtils.degToRad(r.z)]}
    >
      {part.shape.kind === 'mesh' ? (
        <GlbPart assetId={part.shape.assetId} size={part.shape.size} />
      ) : (
        geometry && (
          <mesh geometry={geometry}>
            <meshStandardMaterial color={part.materialId ? '#c0a080' : '#b9a58a'} roughness={0.7} />
          </mesh>
        )
      )}
    </group>
  );
});

/** Subscribes to one object by id; dragging reads the transient preview position instead. */
export const ObjectMesh = memo(function ObjectMesh({ id }: { id: Id }) {
  const obj = useObject(id);
  const preview = useDragStore((s) => s.objectPositions[id]);
  const invalidate = useThree((s) => s.invalidate);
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
          <PartMesh key={pid} id={pid} />
        ))}
      </group>
    </group>
  );
});
