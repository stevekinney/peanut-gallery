"""Optional, privacy-safe Raindrop monitoring for live evaluation calls."""

import atexit
import importlib
import logging
import os
from threading import Lock
from typing import Any
from uuid import uuid4


LOGGER = logging.getLogger(__name__)


class EvaluationMonitor:
    """Queue one synthetic ``evaluation_call`` event for each live call.

    The SDK is optional and telemetry failures are deliberately isolated from
    evaluation receipts. Callers provide only model-facing synthetic input and
    output; expected labels and credentials never cross this boundary.
    """

    def __init__(self, runner: str, enabled: bool = True) -> None:
        self._runner = runner
        self._lock = Lock()
        self._analytics = None
        self._user_id = ""
        self._write_key = ""
        self._closed = False
        if not enabled:
            return
        self._user_id = os.environ.get("RAINDROP_USER_ID", "").strip()
        self._write_key = os.environ.get("RAINDROP_WRITE_KEY", "").strip()

    @property
    def enabled(self) -> bool:
        return bool(self._user_id and self._write_key)

    def _ensure_initialized(self) -> bool:
        if self._analytics is not None:
            return True
        try:
            self._analytics = importlib.import_module("raindrop.analytics")
            self._analytics.init(self._write_key, auto_instrument=False, app_git=False, local_workshop_url=False)
            self._analytics.set_redact_pii(True)
            atexit.register(self.flush)
            return True
        except Exception as error:  # optional monitoring must never block a run
            self._debug("initialization failed: %s", type(error).__name__)
            self._analytics = None
            return False

    def record(self, *, model: str, input_text: str, output_text: str = "",
               input_tokens: Any = None, output_tokens: Any = None,
               cached_input_tokens: Any = None, latency_ms: Any = None, cost_usd: Any = None,
               status: str, evaluation_id: str, requested_model: str | None = None, stage: str | None = None) -> None:
        """Record safe scalar metrics for one completed provider call."""
        if not self.enabled:
            return
        properties: dict[str, str | int | float | bool] = {
            "runner": self._runner,
            "evaluation_id": evaluation_id,
            "status": status,
        }
        for key, value in (("input_tokens", input_tokens), ("output_tokens", output_tokens),
                           ("cached_input_tokens", cached_input_tokens), ("latency_ms", latency_ms),
                           ("cost_usd", cost_usd), ("requested_model", requested_model), ("stage", stage)):
            if isinstance(value, (str, int, float, bool)) and not isinstance(value, bool):
                properties[key] = value
        try:
            with self._lock:
                if not self._ensure_initialized():
                    return
                if self._closed:
                    return
                event_id = self._analytics.track_ai(
                    user_id=self._user_id,
                    event="evaluation_call",
                    event_id=str(uuid4()),
                    model=model,
                    input=input_text,
                    output=output_text,
                    properties=properties,
                )
                self._debug("queued evaluation_call %s", event_id)
        except Exception as error:  # SDK/network failures do not change receipts
            self._debug("event failed: %s", type(error).__name__)

    def flush(self) -> None:
        if not self.enabled:
            return
        try:
            with self._lock:
                if self._closed or self._analytics is None:
                    return
                result = self._analytics.flush()
                self._closed = True
                self._debug("flush complete: %s", result)
        except Exception as error:
            self._debug("flush failed: %s", type(error).__name__)

    @staticmethod
    def _debug(message: str, *args: Any) -> None:
        if os.environ.get("RAINDROP_DEBUG", "").strip().lower() in {"1", "true", "yes"}:
            LOGGER.warning("raindrop monitor: " + message, *args)
