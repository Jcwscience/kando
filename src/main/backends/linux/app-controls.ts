// SPDX-FileCopyrightText: Kando contributors
// SPDX-License-Identifier: MIT

import { execFile } from 'node:child_process';
import type {
  AppWindow,
  ControlSnapshot,
  ControlTarget,
} from '../../../common/app-controls';
import type { WindowDescription } from '../../../common';
import type { DeepReadonly } from '../../settings';

/** Load PyGObject only for users who request Linux accessibility integration. */
function request<T>(payload: object, timeout = 12000): Promise<T> {
  if (process.platform !== 'linux') {
    throw new Error('Application controls require Linux.');
  }
  return new Promise((resolve, reject) => {
    const child = execFile(
      'python3',
      ['-I', '-c', require('./atspi.py')],
      {
        timeout,
        maxBuffer: 8 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = stderr.trim().split('\n').pop();
          reject(
            new Error(
              detail ||
                'Could not reach AT-SPI. Check Python 3, PyGObject and the AT-SPI 2 bindings.'
            )
          );
        } else {
          try {
            resolve(JSON.parse(stdout));
          } catch (error) {
            reject(error);
          }
        }
      }
    );
    child.stdin.on('error', () => {
      /* Process exit is handled above. */
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

export async function appWindows(windows: readonly WindowDescription[]) {
  const accessible = await request<Omit<AppWindow, 'appName'>[]>({
    op: 'windows',
  });
  return accessible.map((win) => {
    const matches = windows.filter((other) => other.windowName === win.title);
    return {
      ...win,
      appName: matches.length === 1 ? matches[0].appName : win.application,
    };
  });
}

export function pickControl(window: AppWindow) {
  return request<string | null>({ op: 'pick', window }, 90000);
}

export function snapshot(window: AppWindow) {
  return request<ControlSnapshot>({ op: 'snapshot', window });
}

/** Called before the pie takes focus. The bus and object path pin this particular window. */
export async function focusedControlWindow(
  focus: WindowDescription
): Promise<AppWindow | undefined> {
  const windows = await appWindows([]);
  const active = windows.filter((window) => window.active);
  if (
    active.length === 1 &&
    (active[0].title === focus.windowName ||
      (!focus.windowName &&
        active[0].application.toLowerCase() === focus.appName.toLowerCase()))
  ) {
    return active[0];
  }
  const matches = windows.filter(
    (window) =>
      window.title === focus.windowName &&
      window.application.toLowerCase() === focus.appName.toLowerCase()
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export async function activate(window: AppWindow, target: DeepReadonly<ControlTarget>) {
  await request({ op: 'activate', window, target });
}
