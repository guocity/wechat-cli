"""Opt-in CLI automation of the macOS Channels composer, not a native write RPC."""

import hashlib
import json
import re
import subprocess
from pathlib import Path

from pydantic import ValidationError

from wechat_cli.api.schemas import ChannelVideoInput
from wechat_cli.core.errors import AppError
from wechat_cli.core.idempotency import Idempotency
from wechat_cli.host import lock_file

from .channels_publisher import video_source
from .processes import check_instance
from .setup import ASSETS, check_payload, load_runtime

ERRORS = {
    "permission": "Allow Accessibility and Screen Recording for the launching app in macOS Settings.",
    "missing": "WeChat mini-browser is not open.",
    "link": "Keep the official posting link visible in File Transfer, or open the empty composer in WeChat.",
    "composer": "Check Channels sign-in and keep one empty 视频号助手 publishing window visible.",
    "focus": "WeChat lost focus or the composer moved. Inspect the existing draft before continuing.",
    "picker": "Could not verify the exact MP4 in WeChat’s file picker. Check the open dialog.",
    "form": "Could not verify the composer fields or settings. Inspect WeChat; no Publish click was made.",
}


def _posting_chat(client):
    chats = client.chats()["items"]
    name = next((c.get("displayName") for c in chats if c["id"] == "filehelper"), None)
    if name not in {"File Transfer", "文件传输助手"} or sum(c.get("displayName") == name for c in chats) != 1:
        raise AppError("channels_window_link", ERRORS["link"], 409)
    url = "https://channels.weixin.qq.com/platform/post/create"
    if not any(
        item.get("to") == "filehelper" and item.get("kind") == "text" and item.get("content") == url
        for item in client.messages("filehelper", 100)["items"]
    ):
        raise AppError("channels_window_link", ERRORS["link"], 409)
    return name


def _run_window(request):
    try:
        result = subprocess.run(
            ["/usr/bin/osascript", "-l", "JavaScript", str(ASSETS / "channels-window.js")],
            input=json.dumps(request),
            capture_output=True,
            text=True,
            check=True,
            timeout=90 + request["waitSeconds"],
        )
        response = json.loads(result.stdout)
        if isinstance(response, dict):
            error = response.get("error")
            if error in ERRORS:
                raise AppError("channels_window_" + error, ERRORS[error], 409)
            if response.get("status") in {"ready", "action_required", "processing", "submission_requested"}:
                return {**response, "source": "wechat_embedded_window", "acknowledgedByServer": False}
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    raise AppError(
        "channels_operation_interrupted",
        "Window automation was interrupted. Inspect WeChat before retrying; do not use another key.",
        502,
    )


def upload_in_window(directory, client, payload, *, key, post):
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,128}", key):
        raise AppError(
            "invalid_input", "Use an idempotency key of 8–128 letters, digits, underscores or hyphens"
        )
    try:
        data = ChannelVideoInput.model_validate(payload).model_dump(exclude_none=True)
    except ValidationError:
        raise AppError(
            "invalid_input", "Check the Channels title, description, options and video path"
        ) from None
    if not data.get("videoPath") or not data["title"].strip() or not data["description"].strip():
        raise AppError("invalid_input", "The open composer requires a local MP4, --title and --description")
    if "." in data["title"]:
        raise AppError("invalid_input", "WeChat rejects periods in short titles. Use a space instead.")
    if any(len(data[field].splitlines()) != 1 for field in ("title", "description")):
        raise AppError("invalid_input", "Use a single line for each open composer field")
    with video_source(data) as (video, _):
        fingerprint = hashlib.sha256(video).hexdigest()

    def perform():
        status = client.request("/api/native/status")
        app = Path(load_runtime(directory)["app"])
        profile = check_payload(app)
        if profile["build"] != "270692" or status.get("payloadSha256") != profile["payloadSha256"]:
            raise AppError("native_feature_unavailable", "Open composer requires macOS 4.2.1 (270692)", 424)
        if not status.get("accountAvailable") or status.get("state") != "native_ready":
            raise AppError("native_account_not_ready", "Sign in to the configured WeChat first", 409)
        executable = app / "Contents/MacOS/WeChat"
        pid = check_instance(executable)
        if not pid:
            raise AppError("wechat_closed", "The configured WeChat is not running", 409)
        request = {**data, "post": post, "pid": pid, "executable": str(executable)}
        try:
            return _run_window(request)
        except AppError as error:
            if error.code != "channels_window_missing":
                raise
        return _run_window({**request, "fileTransferName": _posting_chat(client)})

    # Scope the key to the entire data directory so switching accounts cannot repeat a public action.
    with lock_file(directory / "channels-window.lock", blocking=False):
        ledger = Idempotency(directory)
        try:
            return ledger.once("channels-window", key, {**data, "post": post, "sha256": fingerprint}, perform)
        finally:
            ledger.close()
