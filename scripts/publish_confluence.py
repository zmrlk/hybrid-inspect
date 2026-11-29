#!/usr/bin/env python3
"""Publish repository documentation to Confluence under one parent page.

Each Markdown file becomes one page, converted by pandoc, with the source path and commit on top.
A page is written only when its source changed since the last publication: the source hash is kept
in the page's version message. Pages are never deleted here; a removed file leaves its last page.

The token should be a scoped API token limited to Confluence pages (read:page:confluence,
write:page:confluence); scoped tokens work only through the API gateway, so CONFLUENCE_BASE_URL is
https://api.atlassian.com/ex/confluence/<cloud id>/wiki.

Environment: CONFLUENCE_BASE_URL, CONFLUENCE_SPACE_ID,
CONFLUENCE_PARENT_ID, CONFLUENCE_EMAIL, CONFLUENCE_API_TOKEN, GITHUB_SHA, GITHUB_REPOSITORY.
Without the e-mail or token the script publishes nothing and exits 0, so forks and installations
without Confluence build normally. With --dry-run it only converts and prints the titles.
"""

import base64
import hashlib
import html
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent

# Titles are unique within a Confluence space shared with other projects, so every title carries
# the product prefix and the first heading of its file.
PREFIX = "RedactBay: "
PATTERNS = ["README.md", "docs/*.md", "docs/evidence/*.md", "docs/adr/*.md"]

# A file that names a path on a developer machine is skipped, so no page shows one.
LOCAL_PATH = re.compile(r"(^|[\s`(])(~/|/Users/|/home/)")


def documents():
    """(path, title) pairs in publication order."""
    docs = []
    for pattern in PATTERNS:
        for path in sorted(ROOT.glob(pattern)):
            heading = first_heading(path.read_text(encoding="utf-8")) or path.stem
            docs.append((path.relative_to(ROOT).as_posix(), PREFIX + heading))
    return docs


def first_heading(markdown):
    match = re.search(r"^# (.+)$", markdown, re.MULTILINE)
    return match.group(1).strip() if match else None


def to_storage(path, markdown, commit, repository):
    """Confluence storage XHTML for one file, with links to other files pointing at GitHub."""
    body = subprocess.run(
        ["pandoc", "--from=gfm", "--to=html", "--wrap=none"],
        input=markdown,
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    base = posix_dir(path)

    def absolute(match):
        target = match.group(1)
        if re.match(r"^(https?:|mailto:|#)", target):
            return match.group(0)
        resolved = os.path.normpath(os.path.join(base, target)).replace(os.sep, "/")
        return 'href="https://github.com/%s/blob/main/%s"' % (repository, resolved)

    body = re.sub(r'href="([^"]+)"', absolute, body)
    source = "https://github.com/%s/blob/%s/%s" % (repository, commit, path)
    header = (
        '<p><em>Source: <a href="%s">%s</a>, commit <code>%s</code>. '
        "This page is published automatically; make changes in the repository.</em></p>"
        % (html.escape(source), html.escape(path), html.escape(commit[:7]))
    )
    return header + body


def posix_dir(path):
    parent = pathlib.PurePosixPath(path).parent.as_posix()
    return "" if parent == "." else parent


class Confluence:
    def __init__(self, base_url, email, token):
        self.base_url = base_url.rstrip("/")
        credentials = base64.b64encode(("%s:%s" % (email, token)).encode()).decode()
        self.headers = {
            "Authorization": "Basic " + credentials,
            "Accept": "application/json",
            "Content-Type": "application/json",
        }

    def call(self, method, path, payload=None):
        status, body = self.request(method, path, payload)
        if status >= 400:
            raise SystemExit("%s %s failed: %s %s" % (method, path, status, body[:500]))
        return json.loads(body or "{}")

    def request(self, method, path, payload=None):
        """Status and body of one call; HTTP errors are returned, not raised."""
        data = None if payload is None else json.dumps(payload).encode()
        request = urllib.request.Request(
            self.base_url + path, data=data, method=method, headers=self.headers
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.status, response.read().decode()
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode(errors="replace")

    def probe(self, space_id, parent_id):
        """
        What the token can read, printed so that a failed run names its cause. Only the status is
        printed: the log of a public repository must not carry page data, and a response body
        could inject workflow commands.
        """
        for path in ("/api/v2/pages/%s" % parent_id, "/api/v2/spaces/%s" % space_id):
            status, _ = self.request("GET", path)
            print("::error::probe GET %s -> %s" % (path, status))

    def find(self, parent_id, title):
        """
        The page with this title under the parent, with its current version, or None.

        Published pages live under the parent, so the lookup reads the parent's children and needs
        only the page scope of the token, not a search across the space.
        """
        path = "/api/v2/pages/%s/children?limit=250" % parent_id
        while path:
            response = self.call("GET", path)
            for child in response.get("results", []):
                if child.get("title") == title:
                    return self.call("GET", "/api/v2/pages/%s" % child["id"])
            path = response.get("_links", {}).get("next")
            if path and path.startswith("/wiki"):
                path = path[len("/wiki"):]
        return None

    def publish(self, space_id, parent_id, title, storage, source_hash, commit):
        message = "source %s commit %s" % (source_hash, commit[:7])
        page = self.find(parent_id, title)
        if page is None:
            self.call(
                "POST",
                "/api/v2/pages",
                {
                    "spaceId": space_id,
                    "status": "current",
                    "title": title,
                    "parentId": parent_id,
                    "body": {"representation": "storage", "value": storage},
                },
            )
            return "created"
        version = page["version"]
        if version.get("message", "").startswith("source %s " % source_hash):
            return "unchanged"
        self.call(
            "PUT",
            "/api/v2/pages/%s" % page["id"],
            {
                "id": page["id"],
                "status": "current",
                "title": title,
                "parentId": parent_id,
                "body": {"representation": "storage", "value": storage},
                "version": {"number": version["number"] + 1, "message": message},
            },
        )
        return "updated"


def main():
    dry_run = "--dry-run" in sys.argv
    commit = os.environ.get("GITHUB_SHA") or "local"
    repository = os.environ.get("GITHUB_REPOSITORY", "zmrlk/hybrid-inspect")
    email = os.environ.get("CONFLUENCE_EMAIL")
    token = os.environ.get("CONFLUENCE_API_TOKEN")
    if not dry_run and not (email and token):
        print("::warning::Confluence credentials are not set; documentation was not published.")
        return
    confluence = None
    if not dry_run:
        confluence = Confluence(os.environ["CONFLUENCE_BASE_URL"], email, token)
    try:
        publish_all(confluence, dry_run, commit, repository)
    except SystemExit:
        if confluence is not None:
            confluence.probe(os.environ["CONFLUENCE_SPACE_ID"], os.environ["CONFLUENCE_PARENT_ID"])
        raise


def publish_all(confluence, dry_run, commit, repository):
    for path, title in documents():
        markdown = (ROOT / path).read_text(encoding="utf-8")
        if LOCAL_PATH.search(markdown):
            print("::warning::%s names a local path; not published." % path)
            continue
        storage = to_storage(path, markdown, commit, repository)
        if dry_run:
            print("%s -> %s (%d characters)" % (path, title, len(storage)))
            continue
        source_hash = hashlib.sha256(markdown.encode()).hexdigest()[:16]
        result = confluence.publish(
            os.environ["CONFLUENCE_SPACE_ID"],
            os.environ["CONFLUENCE_PARENT_ID"],
            title,
            storage,
            source_hash,
            commit,
        )
        print("%s -> %s: %s" % (path, title, result))


if __name__ == "__main__":
    main()
