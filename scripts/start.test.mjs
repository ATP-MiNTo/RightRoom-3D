import { describe, expect, it } from 'vitest';
import { DEFAULT_PORT, parseArgs } from './start.mjs';

describe('parseArgs', () => {
  it('defaults to the preview port and opens the browser', () => {
    expect(parseArgs([])).toEqual({ port: DEFAULT_PORT, browser: true });
  });

  it('reads --port and --no-browser, as HomeBase passes them', () => {
    expect(parseArgs(['--port', '41234', '--no-browser'])).toEqual({
      port: 41234,
      browser: false,
    });
    expect(parseArgs(['--', '--no-browser'])).toEqual({ port: DEFAULT_PORT, browser: false });
  });

  it.each([[['--port']], [['--port', '0']], [['--port', '65536']], [['--port', '1.5']]])(
    'refuses a bad port %j',
    (argv) => {
      expect(parseArgs(argv).error).toMatch(/--port/);
    },
  );

  it('refuses an unknown option', () => {
    expect(parseArgs(['--host', '0.0.0.0']).error).toMatch(/unknown option --host/);
  });
});
