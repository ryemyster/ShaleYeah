"""Private, append-only files of records. A record is on disk before the call returns."""

from __future__ import annotations

import json
import os
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from .context import private_file


def open_log(path: str | Path) -> Callable[[dict[str, Any]], None]:
    file = private_file(Path(path).parent, Path(path).name)

    def write(value: dict[str, Any]) -> None:
        fd = os.open(file, os.O_WRONLY | os.O_APPEND | os.O_NOFOLLOW)
        try:
            os.write(fd, (json.dumps(value) + "\n").encode())
            os.fsync(fd)
        finally:
            os.close(fd)

    return write


def open_audit(path: str) -> Callable[[dict[str, Any]], None]:
    """A log that also says when each event was recorded."""
    write = open_log(path)

    def record(event: dict[str, Any]) -> None:
        at = datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        write({"at": at, **event})

    return record
