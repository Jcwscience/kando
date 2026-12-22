// SPDX-FileCopyrightText: Kando contributors
// SPDX-License-Identifier: MIT

import i18next from 'i18next';
import React from 'react';
import { Modal, Button } from '../common';
import type { WindowWithAPIs } from '../../settings-window-api';
import type {
  AppWindow,
  ControlNode,
  ControlSnapshot,
} from '../../../common/app-controls';
import * as classes from './ControlPicker.module.scss';

declare const window: WindowWithAPIs;

type Props = {
  single?: boolean;
  onClose: () => void;
  onSelect: (win: AppWindow, tree: ControlNode[], selected: Set<ControlNode>) => void;
};

function flatten(nodes: ControlNode[]): ControlNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

/** Mounted only while browsing. Editing a workflow reuses the same single-control picker. */
export default function ControlPicker({ single, onClose, onSelect }: Props) {
  const [windows, setWindows] = React.useState<AppWindow[]>([]);
  const [win, setWin] = React.useState<AppWindow>();
  const [snapshot, setSnapshot] = React.useState<ControlSnapshot>();
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [query, setQuery] = React.useState('');
  const [selected, setSelected] = React.useState(() => new Set<ControlNode>());
  const [visual, setVisual] = React.useState(false);
  const [image, setImage] = React.useState('');
  const [expanded, setExpanded] = React.useState(() => new Set<ControlNode>());

  React.useEffect(() => {
    let live = true;
    window.settingsAPI
      .appWindows()
      .then((list) => {
        if (live) {
          setWindows(list);
          setLoading(false);
        }
      })
      .catch((cause) => {
        if (live) {
          setError(String(cause));
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, []);

  React.useEffect(() => {
    if (!win) {
      return;
    }
    let live = true;
    setLoading(true);
    setError('');
    setSnapshot(undefined);
    setVisual(false);
    setSelected(new Set());
    setQuery('');
    setExpanded(new Set());
    window.settingsAPI
      .controlTree(win)
      .then((tree) => {
        if (live) {
          setSnapshot(tree);
        }
      })
      .catch((cause) => {
        if (live) {
          setError(String(cause));
        }
      })
      .finally(() => {
        if (live) {
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [win]);

  React.useEffect(() => {
    let live = true;
    setImage('');
    if (win && visual) {
      window.settingsAPI
        .controlPreview(win)
        .then((data) => {
          if (live) {
            setImage(data);
          }
        })
        .catch(() => {
          /* Geometry is sufficient when capture is unavailable. */
        });
    }
    return () => {
      live = false;
    };
  }, [win, visual]);

  function candidates(node: ControlNode) {
    return single
      ? node.action
        ? [node]
        : []
      : flatten([node]).filter((item) => item.action && !item.children.length);
  }

  function toggle(node: ControlNode) {
    const items = candidates(node);
    if (single) {
      setSelected(new Set(items));
      return;
    }
    const next = new Set(selected);
    const remove = items.every((item) => next.has(item));
    for (const item of items) {
      if (remove) {
        next.delete(item);
      } else {
        next.add(item);
      }
    }
    setSelected(next);
  }

  const term = query.trim().toLowerCase();
  function renderList(nodes: ControlNode[], showAll = false): React.ReactNode {
    return nodes.map((node) => {
      const matches = node.label.toLowerCase().includes(term);
      if (
        !showAll &&
        !matches &&
        !flatten(node.children).some((n) => n.label.toLowerCase().includes(term))
      ) {
        return null;
      }
      const items = candidates(node);
      const checked = items.length > 0 && items.every((item) => selected.has(item));
      const open = expanded.has(node) || !!term;
      return (
        <li key={node.key}>
          {node.children.length > 0 && (
            <button
              type="button"
              aria-label={
                open
                  ? i18next.t('settings.app-controls.collapse')
                  : i18next.t('settings.app-controls.expand')
              }
              aria-expanded={open}
              onClick={() => {
                const next = new Set(expanded);
                if (open) {
                  next.delete(node);
                } else {
                  next.add(node);
                }
                setExpanded(next);
              }}>
              {open ? '▾' : '▸'}
            </button>
          )}
          <label>
            <input
              type={single ? 'radio' : 'checkbox'}
              checked={checked}
              disabled={!items.length}
              onChange={() => toggle(node)}
            />{' '}
            {node.label}
          </label>
          {node.value && (
            <small>
              {' '}
              {node.value.current} ({node.value.min}–{node.value.max})
            </small>
          )}
          {open && node.children.length > 0 && (
            <ul>{renderList(node.children, showAll || matches)}</ul>
          )}
        </li>
      );
    });
  }

  return (
    <Modal
      isVisible
      maxWidth={680}
      title={
        single
          ? i18next.t('settings.app-controls.choose-control')
          : i18next.t('settings.app-controls.import')
      }
      onClose={onClose}>
      <div className={classes.picker}>
        <select
          aria-label={i18next.t('settings.app-controls.window')}
          value={win ? windows.indexOf(win) : ''}
          onChange={(event) => setWin(windows[Number(event.target.value)])}>
          <option disabled value="">
            {i18next.t('settings.app-controls.choose-window')}
          </option>
          {windows.map((w, index) => (
            <option key={w.bus + w.path} value={index}>
              {w.application} — {w.title}
            </option>
          ))}
        </select>
        {loading && <p>{i18next.t('settings.app-controls.loading')}</p>}
        {!loading && !windows.length && !error && (
          <p>{i18next.t('settings.app-controls.no-windows')}</p>
        )}
        {error && <p role="alert">{error}</p>}
        {snapshot && (
          <>
            <div>
              {snapshot.canPickInWindow && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const key = await window.settingsAPI.pickControl(win);
                      if (!key) {
                        return;
                      }
                      const node = flatten(snapshot.tree).find(
                        (item) => item.key === key
                      );
                      if (!node || !candidates(node).length) {
                        throw new Error(i18next.t('settings.app-controls.changed'));
                      }
                      toggle(node);
                    } catch (cause) {
                      setError(String(cause));
                    }
                  }}>
                  {i18next.t('settings.app-controls.pick-window')}
                </button>
              )}
              <button type="button" onClick={() => setVisual(!visual)}>
                {visual
                  ? i18next.t('settings.app-controls.search-list')
                  : i18next.t('settings.app-controls.pick-visually')}
              </button>
            </div>
            {visual && snapshot.width > 0 && snapshot.height > 0 ? (
              <>
                <small>
                  {image
                    ? i18next.t('settings.app-controls.preview-hint')
                    : i18next.t('settings.app-controls.layout-hint')}
                </small>
                <div
                  className={classes.preview}
                  style={{
                    aspectRatio: snapshot.width / snapshot.height,
                    backgroundImage: image ? `url(${image})` : undefined,
                  }}>
                  {flatten(snapshot.tree)
                    .filter(
                      (n) =>
                        n.bounds &&
                        candidates(n).length &&
                        (n.action || !n.children.some((child) => child.bounds))
                    )
                    .map((n) => {
                      const [x, y, w, h] = n.bounds;
                      return (
                        <button
                          key={n.key}
                          type="button"
                          title={n.label}
                          aria-label={n.label}
                          aria-pressed={candidates(n).every((v) => selected.has(v))}
                          style={{
                            left: (100 * x) / snapshot.width + '%',
                            top: (100 * y) / snapshot.height + '%',
                            width: (100 * w) / snapshot.width + '%',
                            height: (100 * h) / snapshot.height + '%',
                          }}
                          onClick={() => toggle(n)}>
                          {image ? '' : n.label}
                        </button>
                      );
                    })}
                </div>
              </>
            ) : (
              <>
                <input
                  aria-label={i18next.t('settings.app-controls.search')}
                  placeholder={i18next.t('settings.app-controls.search')}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <div className={classes.tree}>
                  <ul>{renderList(snapshot.tree)}</ul>
                </div>
                {!snapshot.tree.length && (
                  <p>{i18next.t('settings.app-controls.empty')}</p>
                )}
              </>
            )}
            {snapshot.warnings.length > 0 && (
              <details>
                <summary>{i18next.t('settings.app-controls.incomplete')}</summary>
                {snapshot.warnings.join('\n')}
              </details>
            )}
            <Button
              isDisabled={!selected.size}
              label={
                single
                  ? i18next.t('settings.app-controls.use')
                  : i18next.t('settings.app-controls.import-count', {
                      count: selected.size,
                    })
              }
              onClick={() => onSelect(win, snapshot.tree, selected)}
            />
          </>
        )}
      </div>
    </Modal>
  );
}
