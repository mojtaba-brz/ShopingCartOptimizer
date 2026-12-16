"""Fail closed on unexpected APK permissions, debug flags or publisher certificate."""
import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import xml.etree.ElementTree as ET

ANDROID = "{http://schemas.android.com/apk/res/android}"
PACKAGE = "ir.sabadchin.app"
ALLOWED = {
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.RECEIVE_BOOT_COMPLETED",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
    "android.permission.WAKE_LOCK",
    "android.permission.POST_NOTIFICATIONS",
    PACKAGE + ".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
}

def check_manifest(root, merged=True):
    app = root.find("application")
    if app is None:
        raise ValueError("Missing application")
    if merged and root.get("package") != PACKAGE:
        raise ValueError("Unexpected package")
    for flag in ("debuggable", "testOnly"):
        if app.get(ANDROID + flag, "false") != "false":
            raise ValueError("Unsafe application flag: " + flag)
    for flag in ("allowBackup", "usesCleartextTraffic"):
        if app.get(ANDROID + flag) != "false":
            raise ValueError("Expected false: " + flag)
    permissions = {node.get(ANDROID + "name") for node in root
                   if node.tag.startswith("uses-permission")}
    unexpected = permissions - ALLOWED
    if unexpected:
        raise ValueError("Unexpected permissions: " + repr(unexpected))
    if "android.permission.INTERNET" not in permissions:
        raise ValueError("Missing INTERNET")
    custom = PACKAGE + ".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"
    if custom in permissions and not any(
        p.get(ANDROID + "name") == custom and
        p.get(ANDROID + "protectionLevel") in ("signature", "0x00000002", "0x2", "2")
        for p in root.findall("permission")
    ):
        raise ValueError("Receiver permission must be signature-protected")
    for component in app:
        if component.tag in ("service", "receiver", "provider", "activity", "activity-alias"):
            if component.get(ANDROID + "exported") == "true" and not (
                component.tag == "activity" and component.get(ANDROID + "name", "").endswith(".MainActivity")
            ):
                raise ValueError("Unexpected exported component: " + str(component.get(ANDROID + "name")))

def tool(name, glob):
    found = shutil.which(name)
    if found:
        return found
    sdk = Path(os.environ["ANDROID_HOME"])
    candidates = sorted(sdk.glob(glob))
    if not candidates:
        raise ValueError("Missing Android SDK tool: " + name)
    return str(candidates[-1])

def certificate(value):
    clean = value.replace(":", "").strip().lower()
    if not re.fullmatch(r"[0-9a-f]{64}", clean):
        raise ValueError("Expected a 64-digit SHA-256 certificate fingerprint")
    return clean

def verify_signer(output, expected):
    actual = re.findall(r"^Signer #\d+ certificate SHA-256 digest: (\S+)\s*$", output, re.M)
    expected = certificate(expected)
    if len(actual) != 1:
        raise ValueError(f"Expected exactly one numbered APK signer certificate; found {len(actual)}. "
                         "Check apksigner output format and signer count.")
    actual = certificate(actual[0])
    if actual != expected:
        raise ValueError(f"APK signer does not match the pinned publisher certificate: "
                         f"expected SHA-256 {expected}; actual SHA-256 {actual}")
    print(f"Publisher certificate SHA-256 verified: {actual}")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("apk")
    parser.add_argument("--unsigned", action="store_true", help="CI candidate only; never publish")
    parser.add_argument("--apksigner", help="Explicit SDK apksigner executable; pin this in release CI")
    args = parser.parse_args()
    analyzer = tool("apkanalyzer", "cmdline-tools/*/bin/apkanalyzer")
    manifest = subprocess.check_output([analyzer, "manifest", "print", args.apk], text=True)
    check_manifest(ET.fromstring(manifest))
    if not args.unsigned:
        expected = certificate(os.environ.get("SABADCHIN_SIGNING_CERT_SHA256", ""))
        signer = args.apksigner or tool("apksigner", "build-tools/*/apksigner")
        print(f"APK signature verifier: {signer}", flush=True)
        subprocess.run([signer, "version"], check=True)
        result = subprocess.check_output([signer, "verify", "--verbose", "--print-certs", args.apk], text=True)
        verify_signer(result, expected)
    print("APK security gate passed" + (" (unsigned CI candidate only)" if args.unsigned else " (publisher signature verified)"))

if __name__ == "__main__":
    main()
