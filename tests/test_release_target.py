import importlib.util
import json
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("check_release_target", Path(__file__).resolve().parents[1] / "release" / "check-release-target.py")
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)


class ReleaseTargetTest(unittest.TestCase):
    repo, tag, sha = "owner/repo", "v0.21.0", "a" * 40

    def ref(self, tag=None, sha=None, kind="commit"):
        return {"ref": "refs/tags/" + (tag or self.tag), "object": {"type": kind, "sha": sha or self.sha}}

    def release(self, draft=False, target=None):
        return {"tag_name": self.tag, "draft": draft, "target_commitish": target or self.sha}

    def state(self, tags, releases):
        with patch.object(check, "records", side_effect=[tags, releases]):
            return check.release_state(self.repo, self.tag, self.sha)

    def test_missing_and_prefix_only(self):
        self.assertEqual(self.state([], []), "new")
        self.assertEqual(self.state([self.ref(tag=self.tag + "-preview")], []), "new")

    def test_matching_tag_and_draft(self):
        self.assertEqual(self.state([self.ref()], []), "new")
        self.assertEqual(self.state([], [self.release(draft=True)]), "draft")
        self.assertEqual(self.state([self.ref()], [self.release()]), "published")

    def test_conflicts(self):
        for tags, releases in [([self.ref(sha="b" * 40)], []), ([self.ref(kind="tag")], []), ([], [self.release()]), ([], [self.release(draft=True, target="main")])]:
            with self.subTest(tags=tags, releases=releases), self.assertRaises(ValueError):
                self.state(tags, releases)

    def test_paginated_response(self):
        response = subprocess.CompletedProcess([], 0, stdout=json.dumps([[self.ref()], []]))
        with patch.object(check.subprocess, "run", return_value=response) as run:
            self.assertEqual(check.records("endpoint"), [self.ref()])
            self.assertTrue(run.call_args.kwargs["check"])
            self.assertEqual(run.call_args.args[0], ["gh", "api", "--paginate", "--slurp", "endpoint"])

    def test_api_error_is_not_absence(self):
        with patch.object(check.subprocess, "run", side_effect=subprocess.CalledProcessError(1, "gh", output='{"message":"Forbidden"}')):
            with self.assertRaises(subprocess.CalledProcessError):
                check.records("endpoint")
        response = subprocess.CompletedProcess([], 0, stdout='{"message":"Not Found"}')
        with patch.object(check.subprocess, "run", return_value=response), self.assertRaises(ValueError):
            check.records("endpoint")


if __name__ == "__main__":
    unittest.main()
