import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from '../config/paths';

function readVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')) as {
      version?: string;
    };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export const APP_VERSION = readVersion();
