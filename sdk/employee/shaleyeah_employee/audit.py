"""One private, append-only audit file. A record is on disk before the call returns."""

from __future__ import annotations

import json
import os
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from .context import private_file


def open_audit(path: str) -> Callable[[dict[str, Any]], None]:
    file = private_file(Path(path).parent, Path(path).name)

    def record(event: dict[str, Any]) -> None:
        at = datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        fd = os.open(file, os.O_WRONLY | os.O_APPEND | os.O_NOFOLLOW)
        try:
            os.write(fd, (json.dumps({"at": at, **event}) + "\n").encode())
            os.fsync(fd)
        finally:
            os.close(fd)

    return record
