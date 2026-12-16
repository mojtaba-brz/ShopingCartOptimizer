"""Regression tests for the final APK manifest policy and certificate parser."""
import importlib.util
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("security_gate", ROOT / "release/security-gate.py")
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

class SecurityGateTests(unittest.TestCase):
    def manifest(self, extra="", app_attrs="", components=""):
        return ET.fromstring(
            '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="ir.sabadchin.app">'
            '<uses-permission android:name="android.permission.INTERNET"/>'
            + extra + '<application android:allowBackup="false" android:usesCleartextTraffic="false" '
            + app_attrs + '>' + components + '</application></manifest>'
        )

    def test_source_manifest(self):
        gate.check_manifest(ET.parse(ROOT / "android/app/src/main/AndroidManifest.xml").getroot(), merged=False)

    def test_allowed(self):
        gate.check_manifest(self.manifest(
            '<uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>',
            components='<activity android:name=".MainActivity" android:exported="true"/>'
        ))

    def test_sensitive_permissions_rejected(self):
        for permission in ("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "ACCESS_BACKGROUND_LOCATION", "CAMERA", "RECORD_AUDIO", "READ_CONTACTS", "REQUEST_INSTALL_PACKAGES"):
            with self.subTest(permission=permission), self.assertRaises(ValueError):
                gate.check_manifest(self.manifest('<uses-permission android:name="android.permission.' + permission + '"/>'))

    def test_debug_and_test_only_rejected(self):
        for flag in ("debuggable", "testOnly"):
            with self.subTest(flag=flag), self.assertRaises(ValueError):
                gate.check_manifest(self.manifest(app_attrs='android:' + flag + '="true"'))

    def test_unexpected_export_rejected(self):
        with self.assertRaises(ValueError):
            gate.check_manifest(self.manifest(components='<service android:name=".Other" android:exported="true"/>'))

    def test_fingerprint_validation(self):
        self.assertEqual(gate.certificate(":".join(["AB"] * 32)), "ab" * 32)
        for value in ("", "not-a-fingerprint", "a" * 63):
            with self.subTest(value=value), self.assertRaises(ValueError):
                gate.certificate(value)

    def test_signer_diagnostics_distinguish_mismatch_from_unreadable_output(self):
        expected = "ab" * 32
        actual = "cd" * 32
        with self.assertRaisesRegex(ValueError, "expected SHA-256 " + expected + "; actual SHA-256 " + actual):
            gate.verify_signer("Signer #1 certificate SHA-256 digest: " + actual, expected)
        with self.assertRaisesRegex(ValueError, "found 0"):
            gate.verify_signer("Source Stamp Signer #1 certificate SHA-256 digest: " + expected, expected)
        with self.assertRaisesRegex(ValueError, "found 2"):
            gate.verify_signer("\n".join("Signer #" + str(i) + " certificate SHA-256 digest: " + expected for i in (1, 2)), expected)

    def test_signer_output(self):
        expected = "ab" * 32
        line = "Signer #1 certificate SHA-256 digest: " + expected
        gate.verify_signer("Verifies\n" + line + "\nSigner #1 certificate SHA-1 digest: other\n", expected)
        for output in ("", line.replace(expected, "cd" * 32),
                       line + "\n" + line.replace("#1", "#2"),
                       "Source Stamp Signer #1 certificate SHA-256 digest: " + expected):
            with self.subTest(output=output), self.assertRaises(ValueError):
                gate.verify_signer(output, expected)

if __name__ == "__main__":
    unittest.main()
