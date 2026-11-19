/** The app version (from the VERSION file, fixed at build time), shown small at the far bottom end. */
export function AppVersion() {
  return (
    <span className="app-version" data-testid="app-version">
      v{__APP_VERSION__}
    </span>
  );
}
