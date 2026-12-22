// SPDX-FileCopyrightText: Kando contributors
// SPDX-License-Identifier: MIT

import { expect } from 'chai';
import { WorkflowExecutor } from '../../src/main/workflow-executor';
import { Notification } from '../../src/main/utils/notification';
import type { KandoApp } from '../../src/main/app';
import {
  AppWindow,
  ControlNode,
  importControlItems,
  chooseAppMenu,
} from '../../src/common/app-controls';
import { MENU_SCHEMA_V2 } from '../../src/common/settings-schemata/menu-settings-v2';

describe('Application menu import', () => {
  const win: AppWindow = {
    application: 'gqrx',
    appName: 'gqrx',
    role: 'frame',
    bus: ':1.8',
    path: '/window',
    title: 'Radio',
  };
  const command: ControlNode = {
    key: 'dsp',
    label: 'Start DSP',
    path: [{ role: 'button', id: 'actionDSP', name: 'Start DSP', uniqueId: true }],
    children: [],
    action: 'press',
    value: null,
  };
  const branch: ControlNode = {
    ...command,
    label: 'File',
    action: null,
    children: [command, { ...command, label: 'Quit' }],
  };

  it('saves selected commands in order under their ancestors with independent labels', () => {
    const items = importControlItems(win, [branch], new Set([command]));
    const menu = MENU_SCHEMA_V2.parse({
      root: {
        type: 'root',
        name: 'Radio',
        icon: 'apps',
        iconTheme: 'material-symbols-rounded',
        children: items,
      },
    });
    const file = menu.root.children[0];
    expect(file.name).to.equal('File');
    if (file.type !== 'submenu' || file.children[0].type !== 'button') {
      throw new Error('Expected nested command');
    }
    expect(file.children.length).to.equal(1);
    file.children[0].name = 'Receive';
    expect(file.children[0].selectWorkflow.actions[1]).to.deep.equal({
      type: 'activate-control',
      target: {
        application: 'gqrx',
        windowRole: 'frame',
        action: 'press',
        path: command.path,
      },
    });
    expect(JSON.stringify(menu)).not.to.contain(':1.8');
  });

  it('uses the secondary binding for the preferred app menu or its fallback', () => {
    const main = {
      shortcut: 'primary',
      shortcutID: 'main',
      focusedShortcut: 'secondary',
      focusedShortcutID: 'focused',
    };
    const radio = { shortcut: '', shortcutID: '', application: 'gqrx' };
    const menus = [main, radio, { ...radio }];
    expect(chooseAppMenu(menus, 'primary', 'gqrx', false)).to.equal(undefined);
    expect(chooseAppMenu(menus, 'secondary', 'GQRX', false)).to.equal(radio);
    expect(chooseAppMenu(menus, 'focused', 'editor', true)).to.equal(main);
    expect(chooseAppMenu(menus, 'secondary', 'gqrx-test', false)).to.equal(main);
  });
});

describe('UI control workflows', () => {
  it('reports the failed step and stops the sequence if the captured window is unavailable', async () => {
    const messages: string[] = [];
    const notifications = Notification.show;
    let closes = 0;
    try {
      Notification.show = (options) => {
        messages.push(options.message);
      };
      const app = {
        getMenuWindow: () => ({
          closeMenu: async () => {
            closes++;
          },
        }),
      } as unknown as KandoApp;
      await WorkflowExecutor.getInstance().executeWorkflow(
        {
          actions: [
            {
              type: 'activate-control',
              target: {
                application: 'gqrx',
                windowRole: 'frame',
                path: [{ name: 'Start DSP', role: 'button', id: 'dsp', uniqueId: true }],
                action: 'press',
              },
            },
            { type: 'close-menu' },
          ],
        },
        app
      );
      expect(messages).to.have.length(1);
      expect(messages[0]).to.include('Step 1 (Start DSP)');
      expect(closes).to.equal(0);
    } finally {
      Notification.show = notifications;
    }
  });
});
