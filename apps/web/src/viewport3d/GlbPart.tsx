import { useEffect, useMemo, useState } from 'react';
import { Mesh, type Material } from 'three';
import type { Vec3 } from '@rp/schema';
import { glbFit } from './glbFit';
import { parseGlb, type ParsedModel } from './glbParse';
import { GHOST_RENDER_ORDER, makeGhost, noRaycast, releaseGhost } from './ghost';
import { useSceneInvalidate } from './ShadowCache';
import {
  installShadowIndex,
  needsShadowStandIn,
  redrawShadowsSoon,
  shadowIndexFor,
} from './shadowIndex';

/**
 * An imported model scaled to the part's real size (mm), centred on the part origin. A `ghost`
 * (compare mode) gets its own see-through copies of the model's materials, casts no shadow and is
 * never hit. A heavy mesh casts no shadow until its simplified stand-in (shadowIndex.ts) is
 * ready, so that the shadow maps are not drawn with the full geometry meanwhile.
 */
export function GlbPart({
  assetId,
  size,
  ghost = false,
}: {
  assetId: string;
  size: Vec3;
  ghost?: boolean;
}) {
  const invalidate = useSceneInvalidate();
  const [model, setModel] = useState<ParsedModel | null>(null);

  useEffect(() => {
    let alive = true;
    const owned: Material[] = [];
    parseGlb(assetId)
      .then((m) => {
        if (!alive) return;
        const scene = m.scene.clone(true);
        const heavy: Mesh[] = [];
        scene.traverse((o) => {
          o.castShadow = !ghost;
          o.receiveShadow = !ghost;
          const mesh = o as Mesh;
          if (!ghost && mesh.isMesh && needsShadowStandIn(mesh)) {
            mesh.castShadow = false;
            heavy.push(mesh);
          }
          if (ghost && o instanceof Mesh) {
            const list = Array.isArray(o.material) ? o.material : [o.material];
            const copies = list.map((mat: Material) => {
              const c = mat.clone();
              makeGhost(c);
              owned.push(c);
              return c;
            });
            o.material = Array.isArray(o.material) ? copies : copies[0]!;
            o.raycast = noRaycast;
            o.renderOrder = GHOST_RENDER_ORDER;
          }
        });
        setModel({ scene, bounds: m.bounds });
        if (heavy.length === 0) return;
        const settled = heavy.map(async (mesh) => {
          const standIn = await shadowIndexFor(mesh.geometry);
          if (!alive) return;
          if (standIn) installShadowIndex(mesh, standIn);
          mesh.castShadow = true;
        });
        return Promise.all(settled).then(() => {
          if (alive) redrawShadowsSoon(invalidate);
        });
      })
      .catch((e: unknown) => console.error(e));
    return () => {
      alive = false;
      for (const c of owned) {
        releaseGhost(c);
        c.dispose();
      }
    };
  }, [assetId, ghost, invalidate]);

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
