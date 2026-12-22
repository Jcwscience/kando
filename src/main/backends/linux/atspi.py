# SPDX-FileCopyrightText: Kando contributors
# SPDX-License-Identifier: MIT
"""One bounded AT-SPI operation. Only activation changes application state."""
import hashlib
import json
import math
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, GLib

Atspi.set_timeout(800, 1500)
ACTIVATIONS = ("press", "click", "activate", "toggle", "select", "open", "show menu")


def windows():
    for app in Atspi.get_desktop(0):
        try:
            for win in app:
                if win and win.get_role_name() in ("frame", "window", "dialog"):
                    yield win
        except GLib.Error:
            continue


def reference(win):
    return dict(bus=win.app.bus_name, path=win.path,
                application=win.get_application().get_name(), title=win.get_name())


def frame(ref):
    for win in windows():
        if win.app.bus_name == ref["bus"] and win.path == ref["path"]:
            return win
    raise ValueError("The selected window has closed.")


def segment(node):
    try:
        identifier = node.get_accessible_id() or ""
    except GLib.Error:
        identifier = ""
    role = node.get_role_name()
    name = node.get_name() or ""
    # Qt labels a tab strip with its current tab. Identify it by its tab names.
    if role == "page tab list" and node.get_child_count() <= 512:
        name = json.dumps([tab.get_name() for tab in node if tab and tab.get_role_name() == "page tab"])
    return dict(role=role, name=name, id=identifier)


def children(node):
    # Avoid materializing unbounded tables and document trees.
    if node.get_child_count() > 512:
        raise ValueError("Too many children")
    return [(item, segment(item)) for item in node if item]


def sibling_anchor(siblings, index):
    # Qt toolbars may give all checkboxes the same ID and relabel a toggle when
    # it changes state. Require the entire surrounding layout to match.
    identity = [(s["role"], s["id"], s["name"] if i != index else None)
                for i, (_, s) in enumerate(siblings)]
    return hashlib.sha256(json.dumps(identity).encode()).hexdigest()


def actions(node):
    if not node.is_action():
        return []
    names = [node.get_action_name(i) for i in range(node.get_n_actions())]
    return [(i, name) for name in ACTIVATIONS for i, actual in enumerate(names)
            if actual.casefold() == name]


def snapshot(win):
    warnings = []
    budget = 4000

    def visit(parent, path, parent_visible=True):
        nonlocal budget
        result = []
        if len(path) >= 32 or budget <= 0:
            raise ValueError("Tree limit reached")
        siblings = children(parent)
        for index, (node, part) in enumerate(siblings):
            if budget <= 0:
                warnings.append("Tree limit reached")
                break
            budget -= 1
            try:
                part["uniqueId"] = bool(part["id"]) and sum(
                    s["id"] == part["id"] and s["role"] == part["role"]
                    for _, s in siblings) == 1
                state = node.get_state_set()
                if not part["uniqueId"] and part["id"] and state.contains(Atspi.StateType.CHECKABLE):
                    part["toggleAnchor"] = sibling_anchor(siblings, index)
                    part["checked"] = state.contains(Atspi.StateType.CHECKED)
                route = path + [part]
                visible = parent_visible and state.contains(Atspi.StateType.SHOWING)
                descendants = visit(node, route, visible) if node.get_child_count() else []
                ops = actions(node)
                value = None
                if node.is_value():
                    vals = [node.get_minimum_value(), node.get_maximum_value(),
                            node.get_minimum_increment(), node.get_current_value()]
                    if all(math.isfinite(v) for v in vals):
                        value = dict(zip(("min", "max", "step", "current"), vals))
                if not descendants and not ops and not value:
                    continue
                item = dict(key=node.path, path=route, label=node.get_name() or part["role"],
                            children=descendants, action=ops[0][1] if ops else None,
                            value=value)
                if visible and node.is_component():
                    r = node.get_extents(Atspi.CoordType.WINDOW)
                    if r.width > 0 and r.height > 0:
                        item["bounds"] = [r.x, r.y, r.width, r.height]
                # Preserve named groups and menus, eliding anonymous layout wrappers.
                if descendants and not part["name"] and not value and not ops:
                    result.extend(descendants)
                else:
                    result.append(item)
            except (ValueError, GLib.Error) as error:
                warnings.append((part["name"] or part["role"]) + ": " + str(error))
        return result

    tree = visit(win, [])
    r = win.get_extents(Atspi.CoordType.WINDOW)
    return dict(tree=tree, warnings=list(dict.fromkeys(warnings)),
                width=r.width, height=r.height)


def resolve(win, path):
    if not path:
        raise ValueError("Choose a control first.")
    node = win
    for part in path:
        siblings = children(node)
        matches = [(n, s) for n, s in siblings if s["role"] == part["role"]
                   and (not part["id"] or part["id"] == s["id"])]
        if not (part.get("uniqueId") and len(matches) == 1):
            named = [(n, s) for n, s in matches if s["name"] == part["name"]]
            if not named and part.get("toggleAnchor"):
                named = [(n, s) for index, (n, s) in enumerate(siblings)
                         if (n, s) in matches and n.get_state_set().contains(Atspi.StateType.CHECKABLE)
                         and n.get_state_set().contains(Atspi.StateType.CHECKED) != part["checked"]
                         and sibling_anchor(siblings, index) == part["toggleAnchor"]]
            matches = named
        if not matches:
            return None
        if len(matches) != 1:
            raise ValueError("Ambiguous control: " + (part["name"] or part["role"]))
        node = matches[0][0]
    return node


def owned_dialogs(win):
    for other in win.get_application():
        if other.get_role_name() != "dialog" or other.path == win.path:
            continue
        for relation in other.get_relation_set():
            if relation.get_relation_type() == Atspi.RelationType.POPUP_FOR or (
                    relation.get_relation_type() == Atspi.RelationType.SUBWINDOW_OF):
                if any(relation.get_target(i).path == win.path
                       for i in range(relation.get_n_targets())):
                    yield other
                    break


def activate(win, target):
    if win.get_application().get_name() != target["application"]:
        raise ValueError("The focused application does not own this control.")
    deadline = time.monotonic() + 2
    while True:
        roots = [win] if win.get_role_name() == target["windowRole"] else []
        roots.extend(w for w in owned_dialogs(win) if w.get_role_name() == target["windowRole"])
        matches = [n for root in roots if (n := resolve(root, target["path"])) is not None]
        if len(matches) > 1:
            raise ValueError("Several windows contain this control.")
        if matches:
            node = matches[0]
            if not node.get_state_set().contains(Atspi.StateType.ENABLED):
                raise ValueError("Control is disabled.")
            for index, name in actions(node):
                if name == target["action"]:
                    if not node.do_action(index):
                        raise ValueError("Application declined the action.")
                    return
            raise ValueError("Control no longer offers this action.")
        if time.monotonic() >= deadline:
            raise ValueError("Control did not appear.")
        time.sleep(0.1)


def pick_in_window(win):
    """On X11, place a frozen copy over the client and consume the confirmation click."""
    gi.require_version("Gtk", "3.0")
    gi.require_version("GdkX11", "3.0")
    from gi.repository import Gdk, GdkX11, Gtk
    if not isinstance(Gdk.Display.get_default(), GdkX11.X11Display):
        raise ValueError("Picking directly in a window requires X11.")
    if not win.get_state_set().contains(Atspi.StateType.ACTIVE):
        raise ValueError("Could not focus the selected window.")
    tree = snapshot(win)
    rect = win.get_extents(Atspi.CoordType.SCREEN)
    pixels = Gdk.pixbuf_get_from_window(Gdk.get_default_root_window(),
                                        rect.x, rect.y, rect.width, rect.height)
    if not pixels:
        raise ValueError("The window image is unavailable.")

    def candidates(nodes):
        for item in nodes:
            if item.get("bounds") and (item["action"] or item["children"]):
                yield item
            yield from candidates(item["children"])

    controls = list(candidates(tree["tree"]))
    overlay = Gtk.Window(type=Gtk.WindowType.POPUP)
    overlay.set_default_size(rect.width, rect.height)
    overlay.move(rect.x, rect.y)
    overlay.add_events(Gdk.EventMask.POINTER_MOTION_MASK | Gdk.EventMask.BUTTON_RELEASE_MASK
                       | Gdk.EventMask.BUTTON_PRESS_MASK
                       | Gdk.EventMask.KEY_PRESS_MASK)
    current = None
    result = None

    def hover(widget, event):
        nonlocal current
        current = None
        for item in reversed(controls):
            x, y, width, height = item["bounds"]
            if x <= event.x < x + width and y <= event.y < y + height:
                current = item
                break
        widget.queue_draw()

    def draw(_widget, ctx):
        Gdk.cairo_set_source_pixbuf(ctx, pixels, 0, 0)
        ctx.paint()
        if current:
            ctx.rectangle(*current["bounds"])
            ctx.set_source_rgba(0.25, 0.5, 1, 0.3)
            ctx.fill_preserve()
            ctx.set_source_rgb(0.2, 0.4, 1)
            ctx.set_line_width(2)
            ctx.stroke()

    def confirm(widget, event):
        nonlocal result
        hover(widget, event)
        if event.button == 1 and current:
            result = current["key"]
        Gtk.main_quit()

    overlay.connect("draw", draw)
    overlay.connect("motion-notify-event", hover)
    overlay.connect("button-release-event", confirm)
    overlay.connect("key-press-event", lambda _, ev: Gtk.main_quit() if ev.keyval == Gdk.KEY_Escape else False)
    overlay.show_all()
    seat = overlay.get_display().get_default_seat()
    status = seat.grab(overlay.get_window(), Gdk.SeatCapabilities.ALL_POINTING | Gdk.SeatCapabilities.KEYBOARD,
                       False, None, None, None, None)
    if status != Gdk.GrabStatus.SUCCESS:
        overlay.destroy()
        raise ValueError("The desktop could not start visual picking.")
    try:
        Gtk.main()
    finally:
        seat.ungrab()
        overlay.destroy()
    return result


def main(request):
    op = request["op"]
    if op == "windows":
        return [reference(w) | dict(role=w.get_role_name(), active=w.get_state_set().contains(Atspi.StateType.ACTIVE)) for w in windows()]
    win = frame(request["window"])
    if op == "pick":
        return pick_in_window(win)
    if op == "snapshot":
        return snapshot(win)
    if op == "activate":
        return activate(win, request["target"])
    raise ValueError("Unknown operation")


if __name__ == "__main__":
    try:
        print(json.dumps(main(json.load(sys.stdin)), allow_nan=False))
    except Exception as error:
        sys.exit(str(error))
