from http.client import HTTPConnection
from threading import Thread
from http.server import ThreadingHTTPServer
import json
import unittest

from cartoptimizer.server import Handler
from tests.test_optimizer import sample


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown(); cls.server.server_close(); cls.thread.join()

    def request(self, method, path, body=None, headers=None):
        conn = HTTPConnection('127.0.0.1', self.server.server_port, timeout=10)
        conn.request(method, path, body, headers or {})
        response = conn.getresponse(); data = response.read(); conn.close()
        return response.status, data, dict(response.getheaders())

    def test_static_gui_and_headers(self):
        status, body, headers = self.request('GET', '/')
        self.assertEqual(status, 200)
        self.assertIn('هر تومان، به‌جا خرج شود'.encode('utf-8'), body)
        self.assertEqual(headers['X-Frame-Options'], 'DENY')
        self.assertIn("script-src 'self'", headers['Content-Security-Policy'])

    def test_approved_logo_served_locally(self):
        from pathlib import Path
        root = Path(__file__).resolve().parents[1]
        approved = (root / 'android/app/src/main/res/drawable-nodpi/sabadchin_logo.webp').read_bytes()
        status, body, headers = self.request('GET', '/sabadchin-logo.webp')
        self.assertEqual(status, 200)
        self.assertEqual(headers['Content-Type'], 'image/webp')
        self.assertEqual(body, approved)
        self.assertIn(b'href="/sabadchin-logo.webp"', self.request('GET', '/')[1])

    def test_optimize_http_roundtrip(self):
        status, body, _ = self.request('POST', '/api/optimize', json.dumps(sample()), {'Content-Type':'application/json'})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)['total'], 2600)

    def test_json_validation_error(self):
        status, _, _ = self.request('POST', '/api/optimize', '{broken', {'Content-Type':'application/json'})
        self.assertEqual(status, 400)

    def test_other_websites_cannot_write_to_local_server(self):
        status, _, _ = self.request('POST', '/api/optimize', '{}', {'Content-Type':'application/json', 'Origin':'https://evil.example'})
        self.assertEqual(status, 403)
        status, _, _ = self.request('GET', '/', headers={'Host':'evil.example'})
        self.assertEqual(status, 403)

    def test_path_traversal_and_wrong_mime(self):
        self.assertEqual(self.request('GET', '/../models.py')[0], 404)
        self.assertEqual(self.request('POST', '/api/optimize', '{}', {'Content-Type':'text/plain'})[0], 415)

    def test_live_routes_preserve_validation_errors_and_distinguish_transport_errors(self):
        from unittest.mock import Mock, patch
        from cartoptimizer.models import ValidationError
        cases = [
            ('search', 'ابتدا موقعیت تحویل را انتخاب کنید.'),
            ('search', 'ابتدا عملیات جاری را متوقف کنید یا منتظر پایان آن بمانید.'),
            ('search', 'لیست باید بین ۱ تا ۱۵ قلم داشته باشد.'),
            ('location', 'نشانی معتبر نیست.'),
            ('cancel', 'شناسهٔ جست‌وجو معتبر نیست.'),
        ]
        for route, detail in cases:
            service = Mock()
            method = {'search': 'start', 'location': 'select', 'cancel': 'cancel'}[route]
            getattr(service, method).side_effect = ValidationError(detail)
            with self.subTest(route=route, detail=detail), patch('cartoptimizer.server.desktop', return_value=service):
                status, body, _ = self.request('POST', '/api/live/' + route, '{}', {'Content-Type': 'application/json'})
                self.assertEqual(status, 400)
                self.assertEqual(json.loads(body)['error'], detail)
        for route, method, detail in [
            ('addresses', 'addresses', 'ارتباط با سرویس نشانی کامل نشد؛ دوباره تلاش کنید.'),
            ('search', 'start', 'ارتباط با سرویس جست‌وجو کامل نشد؛ دوباره تلاش کنید.'),
        ]:
            service = Mock()
            getattr(service, method).side_effect = OSError('fixture connection error')
            with self.subTest(route=route), patch('cartoptimizer.server.desktop', return_value=service):
                status, body, _ = self.request('POST', '/api/live/' + route, '{}', {'Content-Type': 'application/json'})
                self.assertEqual(status, 400)
                self.assertEqual(json.loads(body)['error'], detail)

    def test_desktop_search_accepts_list_without_reviewed_offers(self):
        import tempfile
        import time
        from unittest.mock import patch
        from cartoptimizer.desktop import DesktopService
        with tempfile.TemporaryDirectory() as folder:
            service = DesktopService(folder, runner=lambda items, location, report: {'items': items})
            service.location = {'address': 'ونک', 'latitude': 35.75, 'longitude': 51.4}
            self.server.desktop = service
            try:
                request = {'items': [{'id': 'milk', 'name': 'شیر', 'quantity': 1}]}
                status, body, _ = self.request('POST', '/api/live/search', json.dumps(request), {'Content-Type': 'application/json'})
                self.assertEqual(status, 200)
                key = json.loads(body)['id']
                for _ in range(50):
                    status, body, _ = self.request('GET', '/api/live/status?id=' + key)
                    if json.loads(body)['state'] != 'running':
                        break
                    time.sleep(.01)
                self.assertEqual(status, 200)
                self.assertEqual(json.loads(body)['state'], 'done')
                self.assertEqual(len(json.loads(body)['result']['items']), 1)
                status, _, _ = self.request('POST', '/api/live/cancel', '{"id":[]}', {'Content-Type': 'application/json'})
                self.assertEqual(status, 400)
            finally:
                del self.server.desktop


if __name__ == '__main__':
    unittest.main()
