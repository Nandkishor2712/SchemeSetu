"""Application-level security and reliability helpers for SchemeSetu."""

import ipaddress
import socket
import threading
import time
from typing import Any, Callable, Dict, Optional
from urllib.parse import urlparse


def is_safe_public_url(url: str) -> bool:
    """Block SSRF targets (localhost, private/link-local/metadata IPs, non-http(s))."""
    if not url or not isinstance(url, str):
        return False
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0") or host.endswith(".local") or host.endswith(".internal"):
        return False
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
            return False
    except ValueError:
        # Hostname rather than literal IP; check if it resolves locally when possible
        try:
            resolved = socket.gethostbyname(host)
            ip = ipaddress.ip_address(resolved)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                return False
        except OSError:
            # Offline/test environments may not resolve DNS; allow valid public domain syntax
            pass
    return True


class StampedeSafeCache:
    """Simple in-memory TTL cache with per-key locking to prevent cache stampedes."""

    def __init__(self, ttl_seconds: float = 30.0):
        self.ttl_seconds = ttl_seconds
        self._store: Dict[str, tuple[float, Any]] = {}
        self._locks: Dict[str, threading.Lock] = {}
        self._meta_lock = threading.Lock()

    def _get_lock(self, key: str) -> threading.Lock:
        with self._meta_lock:
            if key not in self._locks:
                self._locks[key] = threading.Lock()
            return self._locks[key]

    def get_or_set(self, key: str, loader: Callable[[], Any]) -> Any:
        now = time.monotonic()
        cached = self._store.get(key)
        if cached and now - cached[0] < self.ttl_seconds:
            return cached[1]
        lock = self._get_lock(key)
        with lock:
            now = time.monotonic()
            cached = self._store.get(key)
            if cached and now - cached[0] < self.ttl_seconds:
                return cached[1]
            val = loader()
            self._store[key] = (now, val)
            return val

    def invalidate(self, key: Optional[str] = None) -> None:
        with self._meta_lock:
            if key is None:
                self._store.clear()
            else:
                self._store.pop(key, None)
