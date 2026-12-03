"""Regression tests for Guardian's pre-connect SSRF/DNS-rebinding guard."""

from __future__ import annotations

import json
import socket
import threading
import unittest
import urllib.error
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import patch

from guardian.providers.base import ProviderConfig, ProviderError
from guardian.providers.http import HttpProviderAdapter
from guardian.providers.safe_http import resolve_endpoint, safe_urlopen


def _answer(address: str, port: int) -> tuple:
    return (socket.AF_INET, socket.SOCK_STREAM, 6, "", (address, port))


class _JsonHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"ok": True}).encode("utf-8"))

    def do_POST(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self.send_response(302)
        self.send_header("Location", "/redirect-target")
        self.end_headers()

    def log_message(self, *args: object) -> None:
        return


class SsrfHardeningTest(unittest.TestCase):
    def test_hostname_resolving_to_private_address_is_blocked(self) -> None:
        answers = [_answer("127.0.0.1", 443)]
        with patch("guardian.providers.safe_http.socket.getaddrinfo", return_value=answers):
            with self.assertRaises(ProviderError) as caught:
                resolve_endpoint("https://rebind.example.test", allow_private=False)
        self.assertEqual(str(caught.exception), "private_address_blocked")

    def test_mixed_dns_answer_is_rejected_in_full(self) -> None:
        answers = [_answer("93.184.216.34", 443), _answer("127.0.0.1", 443)]
        with patch("guardian.providers.safe_http.socket.getaddrinfo", return_value=answers):
            with self.assertRaises(ProviderError) as caught:
                resolve_endpoint("https://mixed.example.test", allow_private=False)
        self.assertEqual(str(caught.exception), "mixed_dns_answer_blocked")

    def test_credentials_in_url_are_rejected(self) -> None:
        with self.assertRaises(ProviderError) as caught:
            resolve_endpoint("https://user:pass@example.test", allow_private=False)
        self.assertEqual(str(caught.exception), "url_credentials_forbidden")

    def test_http_adapter_resolves_before_request(self) -> None:
        adapter = HttpProviderAdapter(
            ProviderConfig(
                id="test-http",
                type="http",
                base_url="https://rebind.example.test",
                discover_path="/tools",
            )
        )
        answers = [_answer("169.254.169.254", 443)]
        with patch("guardian.providers.safe_http.socket.getaddrinfo", return_value=answers):
            with self.assertRaises(ProviderError) as caught:
                adapter.discover()
        self.assertEqual(str(caught.exception), "private_address_blocked")

    def test_pinned_request_works_with_explicit_private_opt_in(self) -> None:
        server = HTTPServer(("127.0.0.1", 0), _JsonHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = f"http://127.0.0.1:{server.server_port}/ok"
        with safe_urlopen(url, allow_private=True, timeout=2) as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(json.loads(response.read()), {"ok": True})

    def test_redirects_are_not_followed(self) -> None:
        server = HTTPServer(("127.0.0.1", 0), _JsonHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = f"http://127.0.0.1:{server.server_port}/redirect"
        with self.assertRaises(urllib.error.HTTPError) as caught:
            with safe_urlopen(url, method="POST", allow_private=True, timeout=2):
                pass
        self.assertEqual(caught.exception.code, 302)


if __name__ == "__main__":
    unittest.main()
