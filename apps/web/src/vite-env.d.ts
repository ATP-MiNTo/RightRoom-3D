/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vanillajs" />

interface ImportMetaEnv {
  readonly VITE_E2E?: string;
}

/** The app version from the VERSION file, set at build time by vite.config.ts. */
declare const __APP_VERSION__: string;
