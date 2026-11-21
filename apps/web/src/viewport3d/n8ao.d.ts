// The n8ao package ships JavaScript only; this declares the part of it the 3D view uses.
declare module 'n8ao' {
  import type { Camera, Color, Scene, WebGLRenderer } from 'three';
  import { Pass } from 'postprocessing';

  export interface N8AOConfiguration {
    aoSamples: number;
    aoRadius: number;
    denoiseSamples: number;
    denoiseRadius: number;
    denoiseIterations: number;
    distanceFalloff: number;
    intensity: number;
    color: Color;
    gammaCorrection: boolean;
    halfRes: boolean;
    screenSpaceRadius: boolean;
    colorMultiply: boolean;
    transparencyAware: boolean;
    accumulate: boolean;
    neuralDenoise: boolean;
  }

  /** Screen-space ambient occlusion as a postprocessing pass; it reads the composer's depth. */
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: N8AOConfiguration;
    renderTransparency(renderer: WebGLRenderer): void;
  }
}
