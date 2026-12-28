#!/usr/bin/env python3
"""Install the native receiver after Bubblewrap generation; fail if a network receiver remains."""
import json
import sys
from pathlib import Path
from shutil import copy2
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
ANDROID = "http://schemas.android.com/apk/res/android"
A = "{" + ANDROID + "}"
ET.register_namespace("android", ANDROID)
project = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
package = "com.threebot.hafizati"
activity_name = package + ".PrivateShareActivity"
spec = json.loads((project / "twa-manifest.json").read_text(encoding="utf-8"))
if spec.get("packageId") != package or spec.get("shareTarget") is not None:
    raise SystemExit("Unsafe TWA share target or wrong package")
manifest = project / "app/src/main/AndroidManifest.xml"
tree = ET.parse(manifest)
doc = tree.getroot()
if doc.get("package") not in (None, package):
    raise SystemExit("Wrong generated Android package")
app = doc.find("application")
if app is None:
    raise SystemExit("Android application missing")
for activity in list(app):
    if activity.tag == "activity" and activity.get(A + "name") == activity_name:
        app.remove(activity)
# Do not silently remove unrelated existing components. An unexpected legacy
# SEND route could leak text, so abort the build instead.
for action in app.iter("action"):
    if action.get(A + "name") in ("android.intent.action.SEND", "android.intent.action.SEND_MULTIPLE"):
        raise SystemExit("Unexpected legacy SEND receiver")
for meta in app.iter("meta-data"):
    if meta.get(A + "name", "").endswith("METADATA_SHARE_TARGET"):
        raise SystemExit("Unexpected legacy share target metadata")
activity = ET.SubElement(app, "activity", {
    A + "name": activity_name, A + "exported": "true",
    A + "theme": "@android:style/Theme.Material.Light.NoActionBar",
})
filt = ET.SubElement(activity, "intent-filter")
ET.SubElement(filt, "action", {A + "name": "android.intent.action.SEND"})
ET.SubElement(filt, "category", {A + "name": "android.intent.category.DEFAULT"})
ET.SubElement(filt, "data", {A + "mimeType": "text/plain"})
target = project / "app/src/main/java" / Path(*package.split("."))
target.mkdir(parents=True, exist_ok=True)
for name in ("PrivateShareDraft.java", "PrivateShareActivity.java"):
    copy2(ROOT / "android-private-share" / name, target / name)
ET.indent(tree, space="    ")
tree.write(manifest, encoding="utf-8", xml_declaration=True)
