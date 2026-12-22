//////////////////////////////////////////////////////////////////////////////////////////
//   _  _ ____ _  _ ___  ____                                                           //
//   |_/  |__| |\ | |  \ |  |    This file belongs to Kando, the cross-platform         //
//   | \_ |  | | \| |__/ |__|    pie menu. Read more on github.com/menu/kando           //
//                                                                                      //
//////////////////////////////////////////////////////////////////////////////////////////

// SPDX-FileCopyrightText: Simon Schneegans <code@simonschneegans.de>
// SPDX-License-Identifier: MIT

import i18next from 'i18next';
import React from 'react';

import ControlPicker from '../ControlPicker';
import { controlTarget } from '../../../../common/app-controls';
import { Button } from '../../common';
import { DelayActionConfig } from './DelayActionConfig';
import { ExecuteCommandActionConfig } from './ExecuteCommandActionConfig';
import { ExecuteMacroActionConfig } from './ExecuteMacroActionConfig';
import { FocusWindowActionConfig } from './FocusWindowActionConfig';
import { OpenFileActionConfig } from './OpenFileActionConfig';
import { OpenMenuActionConfig } from './OpenMenuActionConfig';
import { OpenURIActionConfig } from './OpenURIActionConfig';
import { SetClipboardActionConfig } from './SetClipboardActionConfig';
import { SendWebSocketMessageActionConfig } from './SendWebSocketMessageActionConfig';
import { SendTCPMessageActionConfig } from './SendTCPMessageActionConfig';
import { SimulateHotkeyActionConfig } from './SimulateHotkeyActionConfig';
import { WorkflowAction } from '../../../../common';

function ControlConfig({
  action,
  update,
}: {
  action: Extract<WorkflowAction, { type: 'activate-control' }>;
  update: (action: WorkflowAction) => void;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button
        isDisabled={!cIsLinux}
        label={
          action.target?.path[action.target.path.length - 1]?.name ||
          i18next.t('settings.app-controls.choose-control')
        }
        onClick={() => setOpen(true)}
      />
      {open && (
        <ControlPicker
          single
          onClose={() => setOpen(false)}
          onSelect={(win, _tree, selected) => {
            update({
              type: 'activate-control',
              target: controlTarget(win, [...selected][0]),
            });
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

/**
 * Returns a config component for the given action.
 *
 * @param action The action for which the config component should be created.
 * @param onUpdateAction Callback when the action is modified.
 * @param onUpdateItem Callback when the container menu item should be modified.
 * @returns The config component for the given action, or null if the type is unknown.
 */
export function getConfigComponent(
  action: WorkflowAction,
  onUpdateAction: (action: WorkflowAction) => void,
  onUpdateItem: (info: { name?: string; icon?: string; iconTheme?: string }) => void
): React.ReactElement | null {
  if (action.type === 'activate-control') {
    return <ControlConfig action={action} update={onUpdateAction} />;
  }
  if (action.type === 'delay') {
    return <DelayActionConfig action={action} onUpdateAction={onUpdateAction} />;
  }

  if (action.type === 'execute-command') {
    return (
      <ExecuteCommandActionConfig
        action={action}
        onUpdateAction={onUpdateAction}
        onUpdateItem={onUpdateItem}
      />
    );
  }

  if (action.type === 'execute-macro') {
    return <ExecuteMacroActionConfig action={action} onUpdateAction={onUpdateAction} />;
  }

  if (action.type === 'focus-window') {
    return <FocusWindowActionConfig action={action} onUpdateAction={onUpdateAction} />;
  }

  if (action.type === 'open-file') {
    return (
      <OpenFileActionConfig
        action={action}
        onUpdateAction={onUpdateAction}
        onUpdateItem={onUpdateItem}
      />
    );
  }

  if (action.type === 'open-menu') {
    return (
      <OpenMenuActionConfig
        action={action}
        onUpdateAction={onUpdateAction}
        onUpdateItem={onUpdateItem}
      />
    );
  }

  if (action.type === 'open-uri') {
    return <OpenURIActionConfig action={action} onUpdateAction={onUpdateAction} />;
  }

  if (action.type === 'set-clipboard') {
    return <SetClipboardActionConfig action={action} onUpdateAction={onUpdateAction} />;
  }

  if (action.type === 'send-websocket-message') {
    return (
      <SendWebSocketMessageActionConfig action={action} onUpdateAction={onUpdateAction} />
    );
  }

  if (action.type === 'send-tcp-message') {
    return <SendTCPMessageActionConfig action={action} onUpdateAction={onUpdateAction} />;
  }

  if (action.type === 'simulate-hotkey') {
    return <SimulateHotkeyActionConfig action={action} onUpdateAction={onUpdateAction} />;
  }

  return null;
}
