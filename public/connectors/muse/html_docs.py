#!/usr/bin/env python3
"""HTML Docs custom connector for Muse; Python 3, no dependencies."""

import argparse
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

API_BASE = "https://www.html-docs.com/api/v1"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # Never forward credentials to a redirect destination.


def segment(value):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", value):
        raise ValueError("Invalid document or block identifier.")
    return value


def request(method, path, payload=None):
    credential = os.environ.get("HTML_DOCS_API_KEY", "").strip()
    if not credential:
        raise ValueError("Connect HTML Docs through Muse's secure credential UI first.")
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    if body is not None and len(body) > 2 * 1024 * 1024:
        raise ValueError("Request exceeds 2 MB. Split the document into smaller parts.")
    req = urllib.request.Request(API_BASE + path, data=body, method=method, headers={
        "Authorization": "Bearer " + credential,
        "x-agent-name": "Muse",
        "Content-Type": "application/json",
        "Accept": "application/json",
    })
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=60) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        # Do not echo response bodies, URLs or request headers into agent logs.
        messages = {
            401: "Reconnect HTML Docs through Muse's secure credential UI.",
            403: "This account does not have permission for that action.",
            404: "Document or block not found. Check the identifier.",
            429: "Rate limited. Wait before retrying; check write outcome first.",
        }
        result = {"error": messages.get(error.code, "Request failed. Check the current state before retrying a write."), "status": error.code}
        retry = error.headers.get("Retry-After", "")
        if retry.isdigit():
            result["retry_after_seconds"] = int(retry)
        raise ConnectorError(result) from None
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        raise ConnectorError({"error": "No valid response received. Check the current state before retrying a write."}) from None


class ConnectorError(Exception):
    pass


def file_content(filename):
    content = Path(filename).read_text(encoding="utf-8")
    if not content.strip():
        raise ValueError("The input file is empty.")
    return content


def document_result(result):
    """Normalize account-owned document handoffs, including older API responses."""
    document_id = segment(result["id"])
    # This connector always authenticates. Do not reuse a published/present link,
    # and do not invent short share codes from IDs or slugs.
    editor_url = "https://www.html-docs.com/documents/" + document_id
    return {
        **redact_tokens(result),
        "url": editor_url,
        "editUrl": editor_url,
        "invite_url": editor_url + "?share=1",
        "message": "Return url as the HTML Doc to edit and comment on. Access depends on document permissions; this link does not invite anyone by itself.",
    }


def execute(args):
    command = args.command
    if command == "list":
        if not 1 <= args.limit <= 200 or args.offset < 0:
            raise ValueError("Use limit 1–200 and a non-negative offset.")
        return request("GET", "/docs?" + urllib.parse.urlencode({"limit": args.limit, "offset": args.offset}))
    if command == "search":
        if not 2 <= len(args.query.strip()) <= 200:
            raise ValueError("Search queries must contain 2–200 characters.")
        query = {"q": args.query}
        if args.workspace:
            query["workspace"] = args.workspace
        return request("GET", "/search?" + urllib.parse.urlencode(query))
    if command == "welcome":
        # Ship the designed template beside this connector; never substitute markdown.
        html = file_content(args.file)
        if "<!doctype html>" not in html.lower() or "<style>" not in html.lower():
            raise ValueError("Use the designed welcome.html template from the connection guide.")
        result = request("POST", "/docs", {"title": "Getting started with Muse and HTML Docs", "html": html})
        return document_result(result)
    if command == "create":
        return document_result(request("POST", "/docs", {"title": args.title, args.format: file_content(args.file)}))
    path = "/docs/" + segment(args.document_id)
    if command in ("read", "link"):
        result = document_result(request("GET", path))
        if command == "link":
            return {key: result[key] for key in ("id", "url", "editUrl", "invite_url", "message")}
        return result
    if command in ("blocks", "comments"):
        return request("GET", path + "/" + command)
    payload = {"content": file_content(args.file)}
    if command == "update-block":
        return request("PATCH", path + "/blocks/" + segment(args.region_key), payload)
    if args.region_key:
        payload["region_key"] = segment(args.region_key)
    return request("POST", path + "/comments", payload)


def parser():
    result = argparse.ArgumentParser(description=__doc__)
    commands = result.add_subparsers(dest="command", required=True)
    listing = commands.add_parser("list")
    listing.add_argument("--limit", type=int, default=20)
    listing.add_argument("--offset", type=int, default=0)
    search = commands.add_parser("search")
    search.add_argument("query")
    search.add_argument("--workspace")
    welcome = commands.add_parser("welcome")
    welcome.add_argument("--file", default=str(Path(__file__).with_name("welcome.html")))
    create = commands.add_parser("create")
    create.add_argument("--title", required=True)
    create.add_argument("--file", required=True)
    create.add_argument("--format", choices=["html", "markdown"], default="html")
    for name in ("read", "link", "blocks", "comments", "update-block", "comment"):
        command = commands.add_parser(name)
        command.add_argument("document_id")
        if name == "update-block":
            command.add_argument("region_key")
        if name == "comment":
            command.add_argument("--region-key")
        if name in ("update-block", "comment"):
            command.add_argument("--file", required=True)
    return result


def redact_tokens(value):
    if isinstance(value, dict):
        return {k: redact_tokens(v) for k, v in value.items() if k not in ("token", "share_token")}
    if isinstance(value, list):
        return [redact_tokens(item) for item in value]
    return value


def main():
    args = parser().parse_args()
    try:
        print(json.dumps(redact_tokens(execute(args)), ensure_ascii=False))
        return 0
    except ConnectorError as error:
        print(json.dumps(error.args[0]), file=sys.stderr)
    except ValueError as error:
        print(json.dumps({"error": str(error)}), file=sys.stderr)
    except OSError:
        print(json.dumps({"error": "Could not read the input file."}), file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
