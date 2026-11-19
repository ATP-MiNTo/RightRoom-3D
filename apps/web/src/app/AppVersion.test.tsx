import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AppVersion } from './AppVersion';

afterEach(cleanup);

const fileVersion = readFileSync(join(import.meta.dirname, '../../../../VERSION'), 'utf8').trim();

describe('AppVersion', () => {
  it('shows the version from the VERSION file', () => {
    render(<AppVersion />);
    expect(screen.getByTestId('app-version')).toHaveTextContent(`v${fileVersion}`);
    expect(__APP_VERSION__).toBe(fileVersion);
  });
});
