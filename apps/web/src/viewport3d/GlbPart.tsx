import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { Box3, Vector3, type Object3D } from 'three';
import type { Vec3 } from '@rp/schema';
import { cachedAsset } from '../persistence/assets';
import { glbFit, type ModelBounds } from './glbFit';

interface ParsedModel {
  scene: Object3D;
  /** Measured once on the parsed scene, before any part transform is applied. */
  bounds: ModelBounds;
}

const parsed = new Map<string, Promise<ParsedModel>>();

function measure(scene: Object3D): ModelBounds {
  const box = new Box3().setFromObject(scene);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  return {
    size: { x: size.x, y: size.y, z: size.z },
    centre: { x: centre.x, y: centre.y, z: centre.z },
  };
}

async function parseGlb(hash: string): Promise<ParsedModel> {
  let p = parsed.get(hash);
  if (!p) {
    p = (async () => {
      const data = cachedAsset(hash);
      if (!data) throw new Error(`asset ${hash} is not loaded`);
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const gltf = await new GLTFLoader().parseAsync(data.slice(0), '');
      return { scene: gltf.scene, bounds: measure(gltf.scene) };
    })();
    parsed.set(hash, p);
  }
  return p;
}

/** An imported model scaled to the part's real size (mm), centred on the part origin. */
export function GlbPart({
  assetId,
  size,
  mirror,
}: {
  assetId: string;
  size: Vec3;
  mirror: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const [model, setModel] = useState<ParsedModel | null>(null);

  useEffect(() => {
    let alive = true;
    parseGlb(assetId)
      .then((m) => {
        if (alive) setModel({ scene: m.scene.clone(true), bounds: m.bounds });
      })
      .catch((e: unknown) => console.error(e));
    return () => {
      alive = false;
    };
  }, [assetId]);

  const fit = useMemo(
    () => (model ? glbFit(model.bounds, { x: size.x, y: size.y, z: size.z }, mirror) : null),
    [model, size.x, size.y, size.z, mirror],
  );
  useEffect(() => invalidate(), [fit, invalidate]);
  if (!model || !fit) return null;

  return (
    <group scale={fit.scale}>
      <primitive object={model.scene} position={fit.offset} />
    </group>
  );
}
