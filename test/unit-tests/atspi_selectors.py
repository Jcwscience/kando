# SPDX-FileCopyrightText: Kando contributors
# SPDX-License-Identifier: MIT

import runpy
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

provider = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'src/main/backends/linux/atspi.py'))
resolve = provider['resolve']


class ControlSelectors(unittest.TestCase):
    def setUp(self):
        self.start = dict(id='QToolButton', role='button', name='Start DSP')
        self.remote = dict(self.start, name='Remote control')
        self.button = Mock()
        self.remote_button = Mock()
        self.nodes = [(self.button, self.start), (self.remote_button, self.remote)]
        self.patch = patch.dict(resolve.__globals__, children=lambda _: self.nodes)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def test_ambiguous_control_fails(self):
        self.assertIs(resolve(None, [self.start]), self.button)
        self.nodes.append((Mock(), self.start.copy()))
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            resolve(None, [self.start])

    def test_renamed_toggle_requires_matching_context_and_state_change(self):
        target = dict(self.start, checked=False, toggleAnchor=provider['sibling_anchor'](self.nodes, 0))
        self.button.get_state_set().contains.return_value = True
        self.start['name'] = 'Stop DSP'
        self.assertIs(resolve(None, [target]), self.button)
        self.nodes.reverse()
        self.assertIsNone(resolve(None, [target]))

    def test_no_activation_when_removed_or_disabled(self):
        win = Mock()
        win.get_application.return_value.get_name.return_value = 'radio'
        win.get_role_name.return_value = 'frame'
        target = dict(application='radio', windowRole='frame', path=[self.start], action='press')
        activate = provider['activate']
        self.button.get_state_set().contains.return_value = False
        with patch.dict(activate.__globals__, owned_dialogs=lambda _: []):
            with self.assertRaisesRegex(ValueError, 'disabled'):
                activate(win, target)
            self.button.do_action.assert_not_called()
        self.nodes.clear()
        self.assertIsNone(resolve(win, [self.start]))


if __name__ == '__main__':
    unittest.main()
