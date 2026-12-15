import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from cartoptimizer.desktop import DesktopService, point, validate_items
from cartoptimizer.models import ValidationError

ITEMS = [{'id': 'milk', 'name': 'شیر', 'query': 'شیر', 'quantity': 1}]
POINT = {'latitude': 35.75, 'longitude': 51.4, 'address': 'تهران، ونک'}


class DesktopTests(unittest.TestCase):
    def test_removed_account_profile_is_not_used_for_search(self):
        options = {}
        def runner(items, location, report, **kwargs):
            options.update(kwargs)
            return {'items': items}
        with tempfile.TemporaryDirectory() as folder:
            service = DesktopService(folder, runner)
            service.location = POINT
            service.account_file.write_text(json.dumps({'status':'signed_in','channel':'chromium'}))
            service.account_directory.mkdir()
            job = service.start(ITEMS)['id']
            for _ in range(100):
                if service.status(job)['state'] != 'running': break
                time.sleep(.01)
            self.assertEqual(service.status(job)['state'], 'done')
            self.assertNotIn('session_directory', options)
            self.assertFalse(hasattr(service, 'account_job'))
            service.clear()
            self.assertFalse(service.account_file.exists())
            self.assertFalse(service.account_directory.exists())

    def test_validated_location_survives_restart_and_clear(self):
        with tempfile.TemporaryDirectory() as folder:
            service = DesktopService(folder)
            with patch('cartoptimizer.desktop.public_json', return_value={'is_in_service_range': False}):
                with self.assertRaises(ValidationError):
                    service.select(POINT)
            self.assertFalse(service.location_file.exists())
            with patch('cartoptimizer.desktop.public_json', return_value={'is_in_service_range': True}):
                service.select(POINT)
            restarted = DesktopService(folder)
            self.assertIn('ونک', restarted.delivery()['location'])
            restarted.clear()
            self.assertEqual(DesktopService(folder).delivery(), {})

    def test_list_validation_rejects_duplicate_ids_and_invalid_quantities(self):
        for items in [[], ITEMS * 2, [{**ITEMS[0], 'quantity': True}], [{**ITEMS[0], 'quantity': 0}]]:
            with self.assertRaises(ValidationError):
                validate_items(items)
        for bad in [None, {**POINT, 'latitude': float('nan')}, {**POINT, 'latitude': True}]:
            with self.assertRaises(ValidationError):
                point(bad)

    def test_cancellation_discards_late_worker_result(self):
        entered, release, finished = threading.Event(), threading.Event(), threading.Event()
        def runner(items, location, report):
            entered.set()
            release.wait(3)
            finished.set()
            return {'items': items}
        with tempfile.TemporaryDirectory() as folder:
            service = DesktopService(folder, runner)
            service.location = POINT
            job = service.start(ITEMS)['id']
            self.assertTrue(entered.wait(2))
            service.cancel(job)
            release.set()
            self.assertTrue(finished.wait(2))
            time.sleep(.03)
            self.assertEqual(service.status(job)['state'], 'cancelled')
            self.assertNotIn('result', service.status(job))

    def test_retry_after_cancel_waits_for_cleanup_without_overlapping_jobs(self):
        entered, release = threading.Event(), threading.Event()
        calls = []
        def runner(items, location, report):
            calls.append(items)
            if len(calls) == 1:
                entered.set()
                release.wait(2)
            return {'items': items}
        with tempfile.TemporaryDirectory() as folder:
            service = DesktopService(folder, runner)
            service.location = POINT
            first = service.start(ITEMS)['id']
            self.assertTrue(entered.wait(2))
            service.cancel(first)
            # Finish cancellation shortly after the second request arrives.
            timer = threading.Timer(.05, release.set)
            timer.start()
            try:
                second = service.start(ITEMS)['id']
                self.assertNotEqual(first, second)
            finally:
                release.set()
                timer.join()
            for _ in range(100):
                if service.status(second)['state'] != 'running':
                    break
                time.sleep(.01)
            self.assertEqual(service.status(second)['state'], 'done')
            self.assertEqual(len(calls), 2)

    def test_failed_thread_start_does_not_leave_phantom_running_job(self):
        with tempfile.TemporaryDirectory() as folder:
            service = DesktopService(folder, runner=lambda *args: {})
            service.location = POINT
            with patch('cartoptimizer.desktop.threading.Thread.start', side_effect=RuntimeError('fixture')):
                with self.assertRaises(RuntimeError):
                    service.start(ITEMS)
            self.assertEqual(service.jobs, {})
            service._ensure_idle()

    def test_live_snapshot_revision_and_final_delivery(self):
        entered, release = threading.Event(), threading.Event()
        def runner(items, location, report):
            report(percent=18, completed=0, partial={'revision': 1, 'items': [{'id':'milk','products':[{'title':'Milk'}]}]})
            entered.set()
            release.wait(3)
            return {'items': items}
        with tempfile.TemporaryDirectory() as folder:
            service = DesktopService(folder, runner)
            service.location = POINT
            job = service.start(ITEMS)['id']
            try:
                self.assertTrue(entered.wait(2))
                self.assertEqual(service.status(job)['percent'], 18)
                self.assertEqual(service.status(job)['completed'], 0)
                self.assertEqual(service.status(job)['partial']['revision'], 1)
                self.assertEqual(service.status(job)['partial']['search_job_id'], job)
                self.assertNotIn('partial', service.status(job, '1'))
                self.assertNotIn('result', service.status(job))
            finally:
                release.set()
            for _ in range(100):
                if service.status(job)['state'] != 'running': break
                time.sleep(.01)
            self.assertEqual(service.status(job)['percent'], 100)
            self.assertNotIn('partial', service.status(job))
            self.assertEqual(service.status(job)['result']['items'][0]['id'], 'milk')
            self.assertEqual(service.status(job)['result']['search_job_id'], job)
            self.assertEqual(service.status(job)['result']['requested_items'], validate_items(ITEMS))
            next_job = service.start(ITEMS)['id']
            self.assertNotEqual(next_job, job)
            for _ in range(100):
                if service.status(next_job)['state'] != 'running': break
                time.sleep(.01)
            self.assertEqual(service.status(next_job)['result']['search_job_id'], next_job)

    def test_network_denial_falls_back_to_another_browser(self):
        from cartoptimizer.desktop import browse, _RetailerNetworkDenied, _BrowserUnavailable
        reports, channels = [], []
        options = {'proxy': {'server': 'http://localhost:8888'}}
        async def collect(items, location, report, *, channel, browser_options, **kwargs):
            channels.append(channel)
            self.assertEqual(browser_options, options)
            report(partial={'revision': 1, 'items': []})
            if channel == 'chrome':
                raise _RetailerNetworkDenied('Page.goto: net::ERR_NETWORK_ACCESS_DENIED')
            if channel == 'msedge':
                raise _BrowserUnavailable('missing')
            return {'items': items}
        with patch('cartoptimizer.desktop._browse_channel', side_effect=collect):
            result = browse(ITEMS, POINT, lambda **fields: reports.append(fields), browser_options=options)
        self.assertEqual(channels, ['chrome', 'msedge', None])
        self.assertEqual(result['items'], ITEMS)
        self.assertEqual([x['partial']['revision'] for x in reports if 'partial' in x], [1, 2, 3])

    def test_network_denial_exhaustion_preserves_diagnostic(self):
        from cartoptimizer.desktop import browse, _RetailerNetworkDenied, _BrowserUnavailable
        with patch('cartoptimizer.desktop._browse_channel', side_effect=[
                _RetailerNetworkDenied('net::ERR_NETWORK_ACCESS_DENIED'),
                _BrowserUnavailable('missing'), _BrowserUnavailable('missing')]) as collect:
            with self.assertRaisesRegex(ValidationError, 'ERR_NETWORK_ACCESS_DENIED'):
                browse(ITEMS, POINT, lambda **fields: None)
            self.assertEqual(collect.call_count, 3)

    def test_explicit_browser_and_unrelated_errors_do_not_trigger_fallback(self):
        from cartoptimizer.desktop import browse, _RetailerNetworkDenied
        for options in [{'channel': 'msedge'}, {'browser_options': {'executable_path': '/fixture/browser'}}]:
            with self.subTest(options=options), patch('cartoptimizer.desktop._browse_channel',
                    side_effect=_RetailerNetworkDenied('net::ERR_NETWORK_ACCESS_DENIED')) as collect:
                with self.assertRaisesRegex(ValidationError, 'ERR_NETWORK_ACCESS_DENIED'):
                    browse(ITEMS, POINT, lambda **fields: None, **options)
                self.assertEqual(collect.call_count, 1)
        with patch('cartoptimizer.desktop._browse_channel',
                side_effect=ValidationError('HTTP 403')) as collect:
            with self.assertRaisesRegex(ValidationError, 'HTTP 403'):
                browse(ITEMS, POINT, lambda **fields: None)
            self.assertEqual(collect.call_count, 1)

    def test_network_denial_classifier_is_specific(self):
        from cartoptimizer.desktop import _network_access_denied
        self.assertTrue(_network_access_denied('Page.goto: net::ERR_NETWORK_ACCESS_DENIED at https://www.digikalajet.com/user/add-address'))
        for error in ['HTTP 403', 'net::ERR_ABORTED', 'Timeout 10000ms exceeded', 'captcha']:
            self.assertFalse(_network_access_denied(error))

    def test_actual_worker_startup_denial_retries_and_closes_browser(self):
        import asyncio
        from types import SimpleNamespace
        from cartoptimizer.desktop import browse, HOME
        attempts, closed, stopped = [], [], []
        class Page:
            def set_default_timeout(self, timeout):
                pass
            async def goto(self, url, **kwargs):
                attempts.append(url)
                raise RuntimeError('Page.goto: net::ERR_NETWORK_ACCESS_DENIED at ' + url)
            async def close(self):
                closed.append('page')
        class Context:
            async def grant_permissions(self, *args, **kwargs):
                pass
            async def add_init_script(self, **kwargs):
                pass
            async def route(self, *args):
                pass
            async def new_page(self):
                return Page()
        class Browser:
            async def new_context(self, **kwargs):
                return Context()
            async def close(self):
                closed.append('browser')
        class Engine:
            def __init__(self):
                self.chromium = self
            async def launch(self, **kwargs):
                return Browser()
            async def stop(self):
                stopped.append(True)
        class Driver:
            async def start(self):
                return Engine()
        api = SimpleNamespace(async_playwright=Driver, Error=RuntimeError)
        with patch.dict('sys.modules', {'playwright.async_api': api}):
            with self.assertRaisesRegex(ValidationError, 'ERR_NETWORK_ACCESS_DENIED'):
                browse(ITEMS, POINT, lambda **fields: None, channel='chrome', workers=1)
        self.assertEqual(attempts, [HOME+'user/add-address']*3)
        self.assertEqual(closed, ['page', 'page', 'page', 'browser'])
        self.assertEqual(stopped, [True])

    def test_browser_driver_startup_has_a_deadline_and_cleans_up(self):
        import asyncio
        from types import SimpleNamespace
        from cartoptimizer.desktop import browse
        class Driver:
            closed = False
            async def start(self):
                await asyncio.Event().wait()
            async def __aexit__(self):
                self.closed = True
        driver = Driver(); wait_for = asyncio.wait_for; reports = []
        async def short_wait(awaitable, timeout):
            return await wait_for(awaitable, min(timeout, .02))
        api = SimpleNamespace(async_playwright=lambda: driver, Error=RuntimeError)
        with patch.dict('sys.modules', {'playwright.async_api':api}), patch('asyncio.wait_for',side_effect=short_wait):
            with self.assertRaisesRegex(ValidationError, 'آماده‌سازی جست‌وجو ظرف ۲۰ ثانیه کامل نشد'):
                browse(ITEMS, POINT, lambda **fields: reports.append(fields))
        self.assertTrue(driver.closed)
        self.assertEqual('آماده‌سازی جست‌وجوی کالاها…', reports[0]['detail'])
        self.assertEqual(0, reports[0]['completed'])
        self.assertEqual(0, reports[0]['active_workers'])
        self.assertEqual([], reports[0]['tasks'])

    def test_unexpected_search_error_keeps_the_actual_reason(self):
        def runner(*args):
            raise RuntimeError('browser connection closed\nCall log: internal detail')
        with tempfile.TemporaryDirectory() as folder:
            service = DesktopService(folder, runner); service.location = POINT
            job = service.start(ITEMS)['id']
            for _ in range(100):
                status = service.status(job)
                if status['state'] != 'running': break
                time.sleep(.01)
            self.assertEqual(status['state'], 'error')
            self.assertIn('RuntimeError', status['error'])
            self.assertIn('browser connection closed', status['error'])
            self.assertNotIn('internal detail', status['error'])

    def test_only_one_job_can_run_and_location_cannot_change_mid_search(self):
        release = threading.Event()
        def runner(items, location, report):
            release.wait(3)
            return {'items': items}
        with tempfile.TemporaryDirectory() as folder:
            service = DesktopService(folder, runner)
            service.location = POINT
            job = service.start(ITEMS)['id']
            try:
                with self.assertRaises(ValidationError):
                    service.start(ITEMS)
                with patch('cartoptimizer.desktop.public_json', return_value={'is_in_service_range': True}):
                    with self.assertRaises(ValidationError):
                        service.select({**POINT, 'address': 'دیگر'})
                self.assertEqual(service.location['address'], POINT['address'])
            finally:
                service.cancel(job)
                release.set()

    def test_hardware_budget_is_bounded_and_preserves_three_cart_baseline(self):
        from cartoptimizer.desktop import resource_budget
        self.assertLessEqual(resource_budget()['workers'], 30)
        self.assertLessEqual(resource_budget()['max_carts'], 6)
        if __import__('os').name == 'nt':
            return  # The Windows memory API is covered by the actual-host bound above.
        for cpu, memory_mb, expected in [(16,8192,30),(32,16384,30),(8,8192,16),
                                         (8,4096,14),(8,1024,2),(16,512,1),(1,8192,2)]:
            with self.subTest(cpu=cpu,memory_mb=memory_mb), patch('cartoptimizer.desktop.os.cpu_count',return_value=cpu), patch('cartoptimizer.desktop.os.sysconf',create=True,side_effect=lambda name: memory_mb*256 if name=='SC_AVPHYS_PAGES' else 4096):
                budget=resource_budget()
                self.assertEqual(budget['workers'],expected)
                self.assertGreaterEqual(budget['max_carts'],3)
                if cpu==1:self.assertEqual(budget['max_carts'],3)

    def test_department_survives_normalization_and_rejects_invalid_values(self):
        from cartoptimizer.models import normalize_snapshot, ValidationError
        from tests.test_optimizer import sample
        data=sample();data['items'][0]['department']='produce'
        self.assertEqual(normalize_snapshot(data)['items'][0]['department'],'produce')
        data['items'][0]['department']='invalid'
        with self.assertRaises(ValidationError):normalize_snapshot(data)

    def test_release_is_shared_by_python_android_and_web(self):
        import cartoptimizer
        root = Path(__file__).resolve().parents[1]
        release = json.loads((root / 'cartoptimizer/release.json').read_text(encoding='utf-8'))
        self.assertEqual(cartoptimizer.__version__, release['version'])
        gradle = (root / 'android/app/build.gradle').read_text(encoding='utf-8')
        self.assertIn('cartwiseRelease.version', gradle)
        self.assertIn('cartwiseRelease.android_version_code', gradle)
        self.assertIn('release.json', gradle)
        self.assertIn('/assets/release.json', (root / 'cartoptimizer/web/version.js').read_text(encoding='utf-8'))
        for file in ['README.md', 'android/README.md', '.github/workflows/android.yml', 'release/prepare-publication-kit.py']:
            self.assertIn(release['version'], (root / file).read_text(encoding='utf-8'))
        for file in ['auto-ui.js', 'live.js']:
            text = (root / 'cartoptimizer/web' / file).read_text(encoding='utf-8')
            self.assertIn('CartwiseRetailer', text)
            self.assertNotIn('window.CartwiseAndroid', text)


if __name__ == '__main__':
    unittest.main()
