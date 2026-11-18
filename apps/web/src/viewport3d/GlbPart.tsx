import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import type { Vec3 } from '@rp/schema';
import { glbFit } from './glbFit';
import { parseGlb, type ParsedModel } from './glbParse';

/** An imported model scaled to the part's real size (mm), centred on the part origin. */
export function GlbPart({ assetId, size }: { assetId: string; size: Vec3 }) {
  const invalidate = useThree((s) => s.invalidate);
  const [model, setModel] = useState<ParsedModel | null>(null);

  useEffect(() => {
    let alive = true;
    parseGlb(assetId)
      .then((m) => {
        if (!alive) return;
        const scene = m.scene.clone(true);
        scene.traverse((o) => {
          o.castShadow = true;
          o.receiveShadow = true;
        });
        setModel({ scene, bounds: m.bounds });
      })
      .catch((e: unknown) => console.error(e));
    return () => {
      alive = false;
    };
  }, [assetId]);

  const fit = useMemo(
    () => (model ? glbFit(model.bounds, { x: size.x, y: size.y, z: size.z }) : null),
    [model, size.x, size.y, size.z],
  );
  useEffect(() => invalidate(), [fit, invalidate]);
  if (!model || !fit) return null;

  return (
    <group scale={fit.scale}>
      <primitive object={model.scene} position={fit.offset} />
    </group>
  );
}
