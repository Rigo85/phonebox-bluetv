"""Read and control the selected desktop media session. Messages use local stdio."""
import hashlib
import json
import os
import sys
from urllib.parse import urlsplit

import dbus

PREFIX = "org.mpris.MediaPlayer2."
ROOT = "/org/mpris/MediaPlayer2"
PLAYER = "org.mpris.MediaPlayer2.Player"
PROPERTIES = "org.freedesktop.DBus.Properties"
SITE = os.environ.get("HIRMOS_HOST", "").strip().lower()
BROWSERS = ("chrome", "chromium", "firefox", "brave", "edge", "vivaldi", "opera")
METHODS = {"play": ("Play", "CanPlay"), "pause": ("Pause", "CanPause"),
           "next": ("Next", "CanGoNext"), "previous": ("Previous", "CanGoPrevious")}


def web_host(url):
    parsed = urlsplit(str(url or "").removeprefix("blob:"))
    return parsed.hostname if parsed.scheme in ("http", "https") else None


class Desktop:
    def __init__(self, bus):
        self.bus = bus
        self.source = None

    def properties(self, owner, interface):
        return self.bus.call_blocking(owner, ROOT, PROPERTIES, "GetAll", "s", (interface,), timeout=2)

    def inspect(self, name, owner):
        root = self.properties(owner, "org.mpris.MediaPlayer2")
        props = self.properties(owner, PLAYER)
        meta = props.get("Metadata", {})
        title = str(meta.get("xesam:title", "")).strip()
        identity = str(root.get("Identity") or name)
        app = (name + " " + identity + " " + str(root.get("DesktopEntry", ""))).lower()
        track_host = web_host(meta.get("xesam:url"))
        hirmos = track_host == SITE or web_host(meta.get("mpris:artUrl")) == SITE or "hirmos" in app
        if not title or (track_host and track_host != SITE and not hirmos):
            return None
        if not hirmos and not any(browser in app for browser in BROWSERS):
            return None
        artists = meta.get("xesam:artist", [])
        artist = artists if isinstance(artists, str) else ", ".join(map(str, artists))
        album = str(meta.get("xesam:album", ""))
        track_key = [owner, str(meta.get("mpris:trackid", "")), title, artist, album]
        anchor = hashlib.sha256(json.dumps(track_key).encode()).hexdigest()
        can_control = bool(props.get("CanControl"))
        actions = [action for action, (_, prop) in METHODS.items() if can_control and props.get(prop)]
        playing = props.get("PlaybackStatus") == "Playing"
        position = props.get("Position")
        return {
            "name": name, "owner": owner, "identity": identity, "verified": hirmos,
            "title": title, "artist": artist, "album": album, "anchor": anchor,
            "active": bool(actions), "playing": playing, "actions": actions,
            "duration": int(meta.get("mpris:length", 0)) // 1000,
            "position": int(position) // 1000 if position is not None else None,
            "statusText": "Control remoto" if hirmos else "Control de " + identity,
        }

    def sources(self):
        sources = []
        for service in self.bus.list_names():
            if not service.startswith(PREFIX):
                continue
            try:
                owner = str(self.bus.get_name_owner(service))
                item = self.inspect(service[len(PREFIX):], owner)
            except dbus.DBusException:
                continue  # A browser may close a player during discovery.
            if item:
                sources.append(item)
        return sorted(sources, key=lambda item: (not item["verified"], not item["playing"], item["name"]))

    def state(self):
        offline = {"active": False, "actions": [], "statusText": "Esperando a Hirmos en la PC"}
        if not self.source:
            return offline
        try:
            source = self.source
            # Address the original unique owner, so a different program cannot inherit its controls.
            if str(self.bus.get_name_owner(PREFIX + source["name"])) != source["owner"]:
                return offline
            item = self.inspect(source["name"], source["owner"])
            if item and (item["verified"] or not source["verified"]):
                return item
        except dbus.DBusException:
            pass
        return offline

    def request(self, msg):
        kind = msg["kind"]
        if kind == "list":
            return self.sources()
        if kind == "select":
            self.source = next((s for s in self.sources() if s["name"] == msg["name"]
                                and s["owner"] == msg["owner"] and s["anchor"] == msg["anchor"]), None)
            return self.source is not None
        current = self.state()
        if kind == "state":
            return {k: v for k, v in current.items() if k not in ("name", "owner", "identity", "verified")}
        if kind != "control" or msg.get("action") not in METHODS:
            return 400
        action = msg["action"]
        if not current["active"] or current["anchor"] != msg.get("anchor") or action not in current["actions"]:
            return 409
        self.bus.call_blocking(self.source["owner"], ROOT, PLAYER, METHODS[action][0], "", (), timeout=2)
        return 200


if __name__ == "__main__":
    try:
        desktop = Desktop(dbus.SessionBus())
    except dbus.DBusException:
        sys.exit("Abre la Terminal del escritorio Linux donde está sonando Hirmos. Aquí no hay acceso a la sesión multimedia.")
    for line in sys.stdin:
        msg = json.loads(line)
        try:
            response = {"id": msg["id"], "value": desktop.request(msg)}
        except dbus.DBusException:
            response = {"id": msg["id"], "error": "El reproductor dejó de responder."}
        print(json.dumps(response), flush=True)
