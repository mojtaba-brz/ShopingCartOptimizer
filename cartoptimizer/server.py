"""Dependency-free loopback web application. Run: python -m cartoptimizer"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import argparse
import json
from pathlib import Path
from threading import BoundedSemaphore
from urllib.parse import urlsplit, parse_qs
import webbrowser

from .adapters.digikala import fetch_product
from .models import ValidationError, normalize_snapshot
from .optimizer import optimize
from . import __version__

WEB = Path(__file__).parent / 'web'
EXAMPLE = Path(__file__).parent / 'demo.json'
BUSY = BoundedSemaphore(2)
DESKTOP_LOCK = __import__('threading').Lock()


def desktop(server):
    from .desktop import DesktopService
    with DESKTOP_LOCK:
        if not hasattr(server, 'desktop'):
            server.desktop = DesktopService()
        return server.desktop


class Handler(BaseHTTPRequestHandler):
    server_version = 'CartOptimizer/0.1'

    def allowed_host(self):
        return self.headers.get('Host') in (f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}')

    def respond(self, status, body, content_type='application/json; charset=utf-8'):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self' https://api.github.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.allowed_host():
            return self.respond(403, {'error': 'Use the localhost application URL'})
        path = urlsplit(self.path).path
        if path == '/api/live/location':
            return self.respond(200, {**desktop(self.server).delivery(), 'app_version': __version__})
        if path == '/api/live/status':
            try:
                params = parse_qs(urlsplit(self.path).query)
                return self.respond(200, desktop(self.server).status(params.get('id', [''])[0], params.get('revision', [None])[0]))
            except ValidationError as exc:
                return self.respond(400, {'error': str(exc)})
        if path == '/assets/release.json':
            return self.respond(200, (Path(__file__).parent / 'release.json').read_bytes())
        if path == '/assets/product-image':
            from .images import read_image
            try:
                body, mime = read_image(parse_qs(urlsplit(self.path).query).get('u', [''])[0])
                return self.respond(200, body, mime)
            except Exception:
                return self.respond(404, b'', 'text/plain')
        if path == '/api/demo':
            return self.respond(200, EXAMPLE.read_bytes())
        assets = {'/': ('index.html', 'text/html; charset=utf-8'),
                  '/sabadchin-logo.webp': ('sabadchin-logo.webp', 'image/webp'),
                  '/favicon.ico': ('sabadchin-logo.webp', 'image/webp'),
                  '/startup.js': ('startup.js', 'text/javascript; charset=utf-8'),
                  '/compact-shopping.js': ('compact-shopping.js', 'text/javascript; charset=utf-8'),
                  '/pending-ux.js': ('pending-ux.js', 'text/javascript; charset=utf-8'),
                  '/shopping-history.js': ('shopping-history.js', 'text/javascript; charset=utf-8'),
                  '/smart-offers.js': ('smart-offers.js', 'text/javascript; charset=utf-8'),
                  '/smart-watch-store.js': ('smart-watch-store.js', 'text/javascript; charset=utf-8'),
                  '/smart-watch-observation.js': ('smart-watch-observation.js', 'text/javascript; charset=utf-8'),
                  '/smart-watch-ui.js': ('smart-watch-ui.js', 'text/javascript; charset=utf-8'),
                  '/app.js': ('app.js', 'text/javascript; charset=utf-8'),
                  '/engine.js': ('engine.js', 'text/javascript; charset=utf-8'),
                  '/mobile.js': ('mobile.js', 'text/javascript; charset=utf-8'),
                  '/live.js': ('live.js', 'text/javascript; charset=utf-8'),
                  '/package-size.js': ('package-size.js', 'text/javascript; charset=utf-8'),
                  '/offer-pricing.js': ('offer-pricing.js', 'text/javascript; charset=utf-8'),
                  '/auto-planner.js': ('auto-planner.js', 'text/javascript; charset=utf-8'),
                  '/auto-ui.js': ('auto-ui.js', 'text/javascript; charset=utf-8'),
                  '/retailer.js': ('retailer.js', 'text/javascript; charset=utf-8'),
                  '/version.js': ('version.js', 'text/javascript; charset=utf-8'),
                  '/fa.css': ('fa.css', 'text/css; charset=utf-8'),
                  '/fonts.css': ('fonts.css', 'text/css; charset=utf-8'),
                  '/design.css': ('design.css', 'text/css; charset=utf-8'),
                  '/design.js': ('design.js', 'text/javascript; charset=utf-8'),
                  '/font-settings.js': ('font-settings.js', 'text/javascript; charset=utf-8'),
                  '/i18n.js': ('i18n.js', 'text/javascript; charset=utf-8'),
                  '/languages.json': ('languages.json', 'application/json; charset=utf-8'),
                  '/Vazirmatn.woff2': ('Vazirmatn.woff2', 'font/woff2'),
                  '/Inter.woff2': ('Inter.woff2', 'font/woff2'),
                  '/Vazirmatn-OFL.txt': ('Vazirmatn-OFL.txt', 'text/plain; charset=utf-8'),
                  '/Inter-OFL.txt': ('Inter-OFL.txt', 'text/plain; charset=utf-8'),
                  '/Amiri-Regular.ttf': ('Amiri-Regular.ttf', 'font/ttf'),
                  '/Amiri-Bold.ttf': ('Amiri-Bold.ttf', 'font/ttf'),
                  '/Estedad.ttf': ('Estedad.ttf', 'font/ttf'),
                  '/Sahel.ttf': ('Sahel.ttf', 'font/ttf'),
                  '/Parastoo.ttf': ('Parastoo.ttf', 'font/ttf'),
                  '/Shabnam.ttf': ('Shabnam.ttf', 'font/ttf'),
                  '/Samim.ttf': ('Samim.ttf', 'font/ttf'),
                  '/Amiri-OFL.txt': ('Amiri-OFL.txt', 'text/plain; charset=utf-8'),
                  '/fa-ui.js': ('fa-ui.js', 'text/javascript; charset=utf-8'),
                  '/retail-types.js': ('retail-types.js', 'text/javascript; charset=utf-8'),
                  '/search-session.js': ('search-session.js', 'text/javascript; charset=utf-8'),
                  '/map.js': ('map.js', 'text/javascript; charset=utf-8'),
                  '/map.css': ('map.css', 'text/css; charset=utf-8'),
                  '/basket-planner.js': ('basket-planner.js', 'text/javascript; charset=utf-8'),
                  '/basket-worker.js': ('basket-worker.js', 'text/javascript; charset=utf-8'),
                  '/comparison.js': ('comparison.js', 'text/javascript; charset=utf-8'),
                  '/checkout.js': ('checkout.js', 'text/javascript; charset=utf-8'),
                  '/style.css': ('style.css', 'text/css; charset=utf-8')}
        if path not in assets:
            return self.respond(404, {'error': 'Not found'})
        filename, mime = assets[path]
        self.respond(200, (WEB / filename).read_bytes(), mime)

    def do_POST(self):
        origin = self.headers.get('Origin')
        if not self.allowed_host() or (origin and origin not in (f'http://127.0.0.1:{self.server.server_port}', f'http://localhost:{self.server.server_port}')):
            return self.respond(403, {'error': 'Requests must originate from this local app'})
        if self.headers.get('Content-Type', '').split(';')[0] != 'application/json':
            return self.respond(415, {'error': 'Use application/json'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 1_000_000:
                return self.respond(413, {'error': 'Request must be between 1 byte and 1 MB'})
            data = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeError):
            return self.respond(400, {'error': 'Invalid JSON request'})
        if not BUSY.acquire(blocking=False):
            return self.respond(429, {'error': 'Optimizer is busy. Try again shortly.'})
        try:
            if self.path.startswith('/api/live/'):
                if not isinstance(data, dict):
                    raise ValidationError('درخواست معتبر نیست.')
                service = desktop(self.server)
                routes = {'/api/live/addresses': lambda: service.addresses(data.get('query')),
                          '/api/live/location': lambda: service.select(data),
                          '/api/live/search': lambda: service.start(data.get('items'),data.get('fee_cache')),
                          '/api/live/clear': lambda: service.clear(),
                          '/api/live/cancel': lambda: service.cancel(data.get('id'))}
                if self.path not in routes:
                    return self.respond(404, {'error': 'Not found'})
                try:
                    self.respond(200, routes[self.path]())
                except ValidationError:
                    # ValidationError subclasses ValueError. Preserve the actual
                    # diagnostic (busy, missing delivery, invalid list, etc.).
                    raise
                except (OSError, ValueError) as exc:
                    detail = ('ارتباط با سرویس نشانی کامل نشد؛ دوباره تلاش کنید.'
                              if self.path in ('/api/live/addresses', '/api/live/location')
                              else 'ارتباط با سرویس جست‌وجو کامل نشد؛ دوباره تلاش کنید.')
                    raise ValidationError(detail) from exc
            elif self.path == '/api/optimize':
                self.respond(200, optimize(data))
            elif self.path == '/api/validate':
                self.respond(200, {'valid': True, 'snapshot': normalize_snapshot(data)})
            elif self.path == '/api/product':
                if not isinstance(data, dict):
                    raise ValidationError('Product request must be an object')
                self.respond(200, fetch_product(data.get('url')))
            else:
                self.respond(404, {'error': 'Not found'})
        except (ValidationError, RecursionError) as exc:
            self.respond(400, {'error': str(exc) if isinstance(exc, ValidationError) else 'Snapshot is too complex'})
        except Exception:
            self.respond(500, {'error': 'Unexpected application error; check the local terminal'})
            import traceback
            traceback.print_exc()
        finally:
            BUSY.release()

    def log_message(self, format, *args):
        # No request bodies, product names, coupon codes or account details in logs.
        pass


def main():
    parser = argparse.ArgumentParser(description='Digikala Supermarket Cart Optimizer')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1', args.port), Handler) as server:
        url = f'http://127.0.0.1:{server.server_port}'
        print(f'Cart Optimizer: {url}\nPress Ctrl+C to stop.', flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
