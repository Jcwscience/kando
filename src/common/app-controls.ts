// SPDX-FileCopyrightText: Kando contributors
// SPDX-License-Identifier: MIT

import type { ChildMenuItem, Menu, WorkflowAction } from './index';

export type ControlTarget = NonNullable<
  Extract<WorkflowAction, { type: 'activate-control' }>['target']
>;

export type AppWindow = {
  bus: string;
  path: string;
  application: string;
  title: string;
  role: string;
  active?: boolean;
  /** Window manager identity used by Kando for shortcut routing. */
  appName: string;
};

export type ControlNode = {
  key: string;
  path: ControlTarget['path'];
  label: string;
  children: ControlNode[];
  action: string | null;
  bounds?: [number, number, number, number];
  value: { min: number; max: number; step: number; current: number } | null;
};

export type ControlSnapshot = {
  tree: ControlNode[];
  warnings: string[];
  canPickInWindow: boolean;
  width: number;
  height: number;
};

export function controlTarget(win: AppWindow, node: ControlNode): ControlTarget {
  return {
    application: win.application,
    windowRole: win.role,
    path: node.path,
    action: node.action,
  };
}

/** Paths identify controls across sessions. Snapshot nodes are only used during selection. */
export function importControlItems(
  win: AppWindow,
  nodes: ControlNode[],
  selected: Set<ControlNode>
): ChildMenuItem[] {
  const items: ChildMenuItem[] = [];
  for (const node of nodes) {
    const children = importControlItems(win, node.children, selected);
    const base = { name: node.label, iconTheme: 'material-symbols-rounded' };
    if (children.length) {
      items.push({ ...base, icon: 'folder', type: 'submenu', children });
    } else if (selected.has(node) && node.action) {
      items.push({
        ...base,
        icon: 'touch_app',
        type: 'button',
        selectWorkflow: {
          actions: [
            { type: 'close-menu' },
            { type: 'activate-control', target: controlTarget(win, node) },
          ],
        },
      });
    }
  }
  return items;
}

/** The menu owning the secondary binding also serves as its fallback. */
export function chooseAppMenu<
  T extends Pick<
    Menu,
    'application' | 'focusedShortcut' | 'focusedShortcutID' | 'shortcut' | 'shortcutID'
  >,
>(menus: readonly T[], trigger: string, appName: string, useID: boolean) {
  if (
    !trigger ||
    menus.some((menu) => (useID ? menu.shortcutID : menu.shortcut) === trigger)
  ) {
    return;
  }
  const fallback = menus.find(
    (menu) => (useID ? menu.focusedShortcutID : menu.focusedShortcut) === trigger
  );
  if (fallback) {
    return (
      menus.find(
        (menu) =>
          menu.application && menu.application.toLowerCase() === appName.toLowerCase()
      ) ?? fallback
    );
  }
}
