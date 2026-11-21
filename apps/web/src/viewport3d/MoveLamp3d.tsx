import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { Id } from '@rp/schema';
import { beginLampDrag, type LampDrag } from '../plan2d/lampDrag';
import { setMoveDragCancel } from '../store/move3d';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { lampGroups, lampLights } from './lightRegistry';
import { elevationFromRay, pickObject, rayToFloor } from './moveMath';
import { objectGroups } from './ObjectMesh';

/** Pointer travel in pixels before a press on the armed lamp turns into a drag. */
const DRAG_THRESHOLD_PX = 4;

interface Drag {
  pointerId: number;
  startPx: { x: number; y: number };
  height: boolean;
  /** World point (metres) under the pointer when it went down. */
  grab: Vector3;
  /** The height of the horizontal plane the pointer slides over, mm. */
  planeMm: number;
  startMm: { x: number; y: number };
  startElevation: number;
  controller: LampDrag | null;
}

/** What the end-to-end tests need to find a lamp on screen. */
let view: { camera: Camera; element: HTMLElement } | null = null;

/** Client coordinates of a rendered lamp's light (where its fixture glows), or null. */
export function lampClientPoint(id: Id): { x: number; y: number } | null {
  const group = lampGroups.get(id);
  const light = lampLights.get(id);
  if (!view || !group || !light) return null;
  group.updateWorldMatrix(true, true);
  const centre = new Vector3().setFromMatrixPosition(light.matrixWorld);
  view.camera.updateMatrixWorld();
  const p = centre.project(view.camera);
  const r = view.element.getBoundingClientRect();
  return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
}

/**
 * Moving a lamp in the 3D view, the same way objects move (see `MoveObject3d`): a double-click on
 * a lamp in Select mode arms it, then a press and drag on it slides it over the horizontal plane
 * through the grabbed point (Shift: up and down) while the camera stays still. The motion goes
 * through the plan's lamp drag, so snapping (a wall lamp to its wall, a ceiling lamp under the
 * ceiling, a floor lamp onto an object), the live preview and the single commit on release all
 * apply. Pointer events come from the canvas itself because the orbit controls listen there too;
 * the capture-phase press switches them off before they see it.
 */
export function MoveLamp3d() {
  const element = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const get = useThree((s) => s.get);

  useEffect(() => {
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const forward = new Vector3();
    let drag: Drag | null = null;
    view = { camera, element };

    const castAt = (e: MouseEvent): Raycaster => {
      const r = element.getBoundingClientRect();
      camera.updateMatrixWorld();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster;
    };
    const setOrbit = (enabled: boolean) => {
      const controls = get().controls as { enabled: boolean } | null;
      if (controls) controls.enabled = enabled;
    };

    const finish = (): Drag | null => {
      const d = drag;
      drag = null;
      setMoveDragCancel(null);
      setOrbit(true);
      if (d) {
        try {
          element.releasePointerCapture?.(d.pointerId);
        } catch {
          // the pointer is already gone
        }
      }
      return d;
    };
    const cancel = () => finish()?.controller?.cancel();

    const onDoubleClick = (e: MouseEvent) => {
      const { tool, cameraMode } = useUiStore.getState();
      // walking, a double-click is part of looking around and arms nothing
      if (tool !== 'select' || cameraMode === 'walk') return;
      const ray = castAt(e);
      const hit = pickObject(ray, lampGroups);
      if (!hit) return;
      // an object in front of the lamp is the one meant (MoveObject3d arms it)
      const obj = pickObject(ray, objectGroups);
      if (obj && obj.distance < hit.distance) return;
      if (!useProjectStore.getState().project.lights[hit.id]) return;
      useUiStore.getState().armLight(hit.id);
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || drag) return;
      const ui = useUiStore.getState();
      const armed = ui.armedLight;
      if (!armed || ui.tool !== 'select') return;
      const lamp = useProjectStore.getState().project.lights[armed];
      if (!lamp) return;
      const ray = castAt(e);
      const hit = pickObject(ray, lampGroups);
      if (!hit || hit.id !== armed) return;
      const planeMm = hit.point.y * 1000;
      const startMm = rayToFloor(ray.ray, planeMm);
      if (!startMm) return;
      setOrbit(false);
      element.setPointerCapture?.(e.pointerId);
      drag = {
        pointerId: e.pointerId,
        startPx: { x: e.clientX, y: e.clientY },
        height: e.shiftKey,
        grab: hit.point,
        planeMm,
        startMm,
        startElevation: lamp.position.y,
        controller: null,
      };
      setMoveDragCancel(cancel);
    };

    const onMove = (e: PointerEvent) => {
      const d = drag;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.controller) {
        if (Math.hypot(e.clientX - d.startPx.x, e.clientY - d.startPx.y) < DRAG_THRESHOLD_PX)
          return;
        const s = useProjectStore.getState();
        const ui = useUiStore.getState();
        if (!ui.armedLight) return cancel();
        d.controller = beginLampDrag(
          s.project,
          s.derived,
          ui.helpers,
          [ui.armedLight],
          ui.armedLight,
          d.startMm,
        );
        if (!d.controller) return;
      }
      const ray = castAt(e).ray;
      if (d.height) {
        camera.getWorldDirection(forward);
        const elevation = elevationFromRay(ray, d.grab, forward, d.startElevation);
        if (elevation !== null) d.controller.move(d.startMm, e.altKey, elevation);
      } else {
        const mm = rayToFloor(ray, d.planeMm);
        if (mm) d.controller.move(mm, e.altKey);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      finish()?.controller?.end();
    };
    const onAbort = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.pointerId) cancel();
    };

    element.addEventListener('dblclick', onDoubleClick);
    element.addEventListener('pointerdown', onDown, true);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onAbort);
    element.addEventListener('lostpointercapture', onAbort);
    return () => {
      cancel();
      element.removeEventListener('dblclick', onDoubleClick);
      element.removeEventListener('pointerdown', onDown, true);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onAbort);
      element.removeEventListener('lostpointercapture', onAbort);
      if (view?.element === element) view = null;
    };
  }, [element, camera, get]);

  return null;
}
