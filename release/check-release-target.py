"""Check release/tag ownership without treating an API error as a missing tag."""
import json
import subprocess
import sys


def records(endpoint):
    result = subprocess.run(
        ["gh", "api", "--paginate", "--slurp", endpoint],
        check=True, stdout=subprocess.PIPE, text=True, encoding="utf-8",
    )
    pages = json.loads(result.stdout)
    if not isinstance(pages, list) or not pages or not all(isinstance(page, list) for page in pages):
        raise ValueError(f"Unexpected API response for {endpoint}")
    return [record for page in pages for record in page]


def release_state(repo, tag, sha):
    # Matching refs returns a successful empty list for an absent tag. Exact
    # filtering matters: v0.21.0 must not match v0.21.0-preview, for example.
    ref = f"refs/tags/{tag}"
    tags = [row for row in records(f"repos/{repo}/git/matching-refs/tags/{tag}") if row["ref"] == ref]
    if len(tags) > 1 or (tags and (tags[0]["object"]["type"] != "commit" or tags[0]["object"]["sha"] != sha)):
        raise ValueError(f"Tag {tag} already points to a different or unsupported Git object")
    releases = [row for row in records(f"repos/{repo}/releases?per_page=100") if row["tag_name"] == tag]
    if len(releases) > 1:
        raise ValueError(f"Multiple releases for {tag}")
    if not releases:
        return "new"
    release = releases[0]
    if release["draft"] is True:
        if release["target_commitish"] != sha:
            raise ValueError(f"Draft {tag} targets a different commit")
        return "draft"
    if release["draft"] is not False or not tags:
        raise ValueError(f"Published release {tag} has no verified matching tag")
    return "published"


if __name__ == "__main__":
    try:
        print(release_state(*sys.argv[1:]))
    except (ValueError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        sys.exit(f"Release target check failed: {error}")
