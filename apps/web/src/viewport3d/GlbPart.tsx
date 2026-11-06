import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { Box3, Vector3, type Object3D } from 'three';
import type { Vec3 } from '@rp/schema';
import { toMetres } from '@rp/units';
import { cachedAsset } from '../persistence/assets';

const parsed = new Map<string, Promise<Object3D>>();

async function parseGlb(hash: string): Promise<Object3D> {
  let p = parsed.get(hash);
  if (!p) {
    p = (async () => {
      const data = cachedAsset(hash);
      if (!data) throw new Error(`asset ${hash} is not loaded`);
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const gltf = await new GLTFLoader().parseAsync(data.slice(0), '');
      return gltf.scene;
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
  const [scene, setScene] = useState<Object3D | null>(null);

  useEffect(() => {
    let alive = true;
    parseGlb(assetId)
      .then((s) => {
        if (alive) setScene(s.clone(true));
      })
      .catch((e: unknown) => console.error(e));
    return () => {
      alive = false;
    };
  }, [assetId]);

  useEffect(() => invalidate(), [scene, size.x, size.y, size.z, mirror, invalidate]);
  if (!scene) return null;

  const box = new Box3().setFromObject(scene);
  const bounds = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  const k = new Vector3(
    bounds.x > 0 ? toMetres(size.x) / bounds.x : 1,
    bounds.y > 0 ? toMetres(size.y) / bounds.y : 1,
    bounds.z > 0 ? toMetres(size.z) / bounds.z : 1,
  );
  return (
    <group scale={[mirror ? -k.x : k.x, k.y, k.z]}>
      <primitive object={scene} position={[-centre.x, -centre.y, -centre.z]} />
    </group>
  );
}
