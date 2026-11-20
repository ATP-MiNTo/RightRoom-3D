import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Box3, Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { Id } from '@rp/schema';
import { expandToLeaves, clickTarget } from '../objects/selection';
import { beginDrag, type DragController } from '../plan2d/objectDrag';
import { setMoveDragCancel } from '../store/move3d';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { elevationFromRay, pickObject, rayToFloor } from './moveMath';
import { lampGroups } from './lightRegistry';
import { objectGroups } from './ObjectMesh';

/** Pointer travel in pixels before a press on the armed object turns into a drag. */
const DRAG_THRESHOLD_PX = 4;

interface Drag {
  pointerId: number;
  startPx: { x: number; y: number };
  height: boolean;
  grabbedId: Id;
  /** World point (metres) under the pointer when it went down. */
  grab: Vector3;
  startMm: { x: number; y: number };
  startElevation: number;
  controller: DragController | null;
}

/** What the end-to-end tests need to find an object on screen. */
let view: { camera: Camera; element: HTMLElement } | null = null;

/** Client coordinates of the centre of a rendered object's bounding box, or null. */
export function objectClientPoint(id: Id): { x: number; y: number } | null {
  const group = objectGroups.get(id);
  if (!view || !group) return null;
  group.updateWorldMatrix(true, true);
  const centre = new Box3().setFromObject(group).getCenter(new Vector3());
  view.camera.updateMatrixWorld();
  const p = centre.project(view.camera);
  const r = view.element.getBoundingClientRect();
  return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
}

/**
 * Moving objects in the 3D view. A double-click on an object in Select mode arms it; a press and
 * drag on the armed object then moves it over the floor (Shift: up and down) while the camera
 * stays still, and any other drag orbits as usual. The motion goes through the same drag
 * controller as the plan, so snapping, collisions, the live preview and the single commit on
 * release all apply. Pointer events come from the canvas element itself because the orbit
 * controls listen there too; the capture-phase press switches them off before they see it.
 */
export function MoveObject3d() {
  const element = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const get = useThree((s) => s.get);

  useEffect(() => {
    const raycaster = new Raycaster();
    let drag: Drag | null = null;
    view = { camera, element };

    const castAt = (e: MouseEvent): Raycaster => {
      const r = element.getBoundingClientRect();
      camera.updateMatrixWorld();
      raycaster.setFromCamera(
        new Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -((e.clientY - r.top) / r.height) * 2 + 1,
        ),
        camera,
      );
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
      const hit = pickObject(ray, objectGroups);
      if (!hit) return;
      // a lamp in front of the object is the one meant (MoveLamp3d arms it)
      const lamp = pickObject(ray, lampGroups);
      if (lamp && lamp.distance <= hit.distance) return;
      const { objects } = useProjectStore.getState().project;
      useUiStore.getState().armObject(clickTarget(objects, hit.id, false));
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || drag) return;
      const ui = useUiStore.getState();
      const armed = ui.armedObject;
      if (!armed || ui.tool !== 'select') return;
      const { objects } = useProjectStore.getState().project;
      if (!objects[armed]) return;
      const ray = castAt(e);
      const hit = pickObject(ray, objectGroups);
      const hitObject = hit && objects[hit.id];
      if (!hit || !hitObject || (hit.id !== armed && hitObject.groupId !== armed)) return;
      const movable = expandToLeaves(objects, [armed]).filter((id) => !objects[id]!.locked);
      if (!movable.includes(hit.id)) {
        ui.setMessage('This object is locked');
        return;
      }
      const startElevation = hitObject.position.y;
      const startMm = rayToFloor(ray.ray, startElevation);
      if (!startMm) return;
      setOrbit(false);
      element.setPointerCapture?.(e.pointerId);
      drag = {
        pointerId: e.pointerId,
        startPx: { x: e.clientX, y: e.clientY },
        height: e.shiftKey,
        grabbedId: hit.id,
        grab: hit.point,
        startMm,
        startElevation,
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
        if (!ui.armedObject) return cancel();
        d.controller = beginDrag(
          s.project,
          s.derived,
          ui.helpers,
          [ui.armedObject],
          d.grabbedId,
          d.startMm,
        );
        if (!d.controller) return;
      }
      const ray = castAt(e).ray;
      if (d.height) {
        const forward = camera.getWorldDirection(new Vector3());
        const elevation = elevationFromRay(ray, d.grab, forward, d.startElevation);
        if (elevation !== null) d.controller.move(d.startMm, e.altKey, elevation);
      } else {
        const mm = rayToFloor(ray, d.startElevation);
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
