"""Desktop retailer driver. Optional app-owned login; no purchase actions."""
from __future__ import annotations
import importlib.util
import json
import math
import os
import shutil
from pathlib import Path
import threading
import time
import uuid
from datetime import datetime, timezone
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from .models import ValidationError

HOME = 'https://www.digikalajet.com/'
WEB = Path(__file__).parent / 'web'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def public_json(path):
    request = Request('https://api.digikalajet.ir' + path,
                      headers={'Accept': 'application/json', 'User-Agent': 'Sabadchin/0.15.1'})
    with build_opener(NoRedirect).open(request, timeout=12) as response:
        raw = response.read(524289)
        if len(raw) > 524288 or response.headers.get_content_type() != 'application/json':
            raise ValidationError('پاسخ سرویس نشانی معتبر نیست.')
    data = json.loads(raw)
    if data.get('status') != 200 or 'data' not in data:
        raise ValidationError('سرویس نشانی پاسخ معتبری نداد.')
    return data['data']


def point(value):
    if not isinstance(value, dict):
        raise ValidationError('نشانی معتبر نیست.')
    try:
        lat, lon = value['latitude'], value['longitude']
        if isinstance(lat, bool) or isinstance(lon, bool):
            raise ValueError()
        lat, lon = float(lat), float(lon)
        label = value.get('address') or value.get('title')
        if not (math.isfinite(lat) and math.isfinite(lon) and abs(lat) <= 90 and abs(lon) <= 180
                and isinstance(label, str) and 1 <= len(label.strip()) <= 300):
            raise ValueError()
        return {'latitude': lat, 'longitude': lon, 'address': label.strip(),
                'title': str(value.get('title') or label)[:300]}
    except (KeyError, TypeError, ValueError):
        raise ValidationError('مختصات یا نام نشانی معتبر نیست.')


def validate_items(items):
    if not isinstance(items, list) or not 1 <= len(items) <= 15:
        raise ValidationError('لیست باید بین ۱ تا ۱۵ قلم داشته باشد.')
    seen, result = set(), []
    for item in items:
        if not isinstance(item, dict):
            raise ValidationError('قلم خرید معتبر نیست.')
        if item.get('department','supermarket') not in ('supermarket','pastry','produce','meat_shop','bakery','pet_shop','all_mart'): raise ValidationError('نوع فروشگاه معتبر نیست.')
        identity, name, qty = item.get('id'), item.get('name'), item.get('quantity')
        query = item.get('query', name)
        if (not isinstance(identity, str) or not 1 <= len(identity) <= 100 or identity in seen
                or not isinstance(name, str) or not 1 <= len(name.strip()) <= 300
                or not isinstance(query, str) or not 1 <= len(query.strip()) <= 300
                or type(qty) is not int or not 1 <= qty <= 50):
            raise ValidationError('نام، تعداد یا شناسهٔ قلم خرید معتبر نیست.')
        seen.add(identity)
        if 'search_mode' in item and item['search_mode'] not in ('adaptive','exhaustive'):
            raise ValidationError('حالت جستجو معتبر نیست.')
        result.append({'id': identity, 'name': name, 'quantity': qty, 'query': query, 'department': item.get('department','supermarket'), **({'search_mode': item['search_mode']} if 'search_mode' in item else {})})
    return result


class DesktopService:
    def __init__(self, directory=None, runner=None):
        base = Path(os.environ.get('LOCALAPPDATA') or Path.home() / '.local' / 'share')
        self.directory = Path(directory) if directory else base / 'Sabadchin'
        self.location_file = self.directory / 'delivery.json'
        self.account_file = self.directory / 'jet-account.json'
        self.account_directory = self.directory / 'jet-browser'
        self.location = None
        self.jobs = {}
        self.closing = False
        self.lock = threading.RLock()
        self.cleanup = threading.Condition(self.lock)
        self.runner = runner or browse
        try:
            self.location = point(json.loads(self.location_file.read_text(encoding='utf-8')))
        except (OSError, ValueError, ValidationError):
            pass

    def _ensure_idle(self):
        if self.closing or any(j['state']=='running' for j in self.jobs.values()):
            raise ValidationError('ابتدا عملیات جاری را متوقف کنید یا منتظر پایان آن بمانید.')

    def addresses(self, query):
        if not isinstance(query, str) or not 2 <= len(query.strip()) <= 200:
            raise ValidationError('نام شهر و خیابان را وارد کنید.')
        rows = public_json('/map/search/?' + urlencode({'q': query.strip()}))
        if not isinstance(rows, list):
            raise ValidationError('نتیجهٔ جست‌وجوی نشانی معتبر نیست.')
        results = []
        for row in rows[:100]:
            try:
                results.append(point(row))
            except ValidationError:
                continue
        return results

    def select(self, value):
        selected = point(value)
        reply = public_json('/map/reverse/no-modal/?' + urlencode({
            'latitude': selected['latitude'], 'longitude': selected['longitude']}))
        if not isinstance(reply, dict) or reply.get('is_in_service_range') is not True:
            raise ValidationError('سوپرمارکت دیجی‌کالا پوشش خدمات در این نقطه را تأیید نکرد؛ نشانی دیگری انتخاب کنید.')
        label=reply.get('approximate_address') or reply.get('address')
        if isinstance(label,str) and 1<=len(label.strip())<=300:selected['address']=label.strip()
        with self.lock:
            if any(j['state'] == 'running' for j in self.jobs.values()):
                raise ValidationError('ابتدا جست‌وجوی جاری را متوقف کنید.')
            self.directory.mkdir(parents=True, exist_ok=True, mode=0o700)
            temp = self.location_file.with_suffix('.tmp')
            temp.write_text(json.dumps(selected, ensure_ascii=False), encoding='utf-8')
            try:
                temp.chmod(0o600)
            except OSError:
                pass
            temp.replace(self.location_file)
            self.location = selected
        return self.delivery()

    def delivery(self):
        with self.lock:
            return {'location': 'ارسال به ' + self.location['address'], 'shipment_type': 'on_demand','coordinates':f"{self.location['latitude']}|{self.location['longitude']}"} if self.location else {}

    def start(self, items, fee_cache=None):
        items = validate_items(items)
        with self.lock:
            if not self.location:
                raise ValidationError('ابتدا موقعیت تحویل را انتخاب کنید.')
            # A cancelled browser may still be closing its pages. Allow a
            # short bounded cleanup window, but never start two active jobs.
            if self.closing:
                self.cleanup.wait_for(lambda: not self.closing, timeout=3)
            self._ensure_idle()
            if self.runner is browse and importlib.util.find_spec('playwright') is None:
                raise ValidationError('اتصال دسکتاپ نصب نیست. در پوشهٔ پروژه اجرا کنید: py -m pip install -e ".[live]"')
            self.jobs = {}  # Retain only the current result, not search history.
            key = uuid.uuid4().hex
            job = {'id': key, 'state': 'running', 'completed': 0, 'total': len(items),
                   'detail': 'آماده‌سازی جست‌وجوی سوپرمارکت دیجی‌کالا…', 'products': 0, 'stores': 0}
            self.jobs[key] = job
            location = dict(self.location)
            try:
                threading.Thread(target=self._run, args=(key, items, location, fee_cache), daemon=True).start()
            except Exception:
                self.jobs.pop(key, None)
                raise
            return {'id': key}

    def _run(self, key, items, location, fee_cache=None):
        def report(**fields):
            with self.lock:
                if self.jobs.get(key, {}).get('state') != 'running':
                    raise InterruptedError()
                # Stamp the authoritative job and submitted row identities at the service boundary.
                for name in ('partial', 'result'):
                    if isinstance(fields.get(name), dict):
                        fields[name] = {**fields[name], 'search_job_id': key, 'requested_items': items}
                self.jobs[key].update(fields)
                if fields.get('state') == 'done': self.jobs[key].pop('partial', None)
        try:
            options={'fee_cache':fee_cache} if isinstance(fee_cache,dict) else {}
            result = self.runner(items, location, report, **options)
            report(result=result, state='done', percent=100, completed=len(items), detail='مقایسه آماده است.')
        except InterruptedError:
            pass
        except Exception as exc:
            with self.lock:
                if self.jobs.get(key, {}).get('state') == 'running':
                    detail = str(exc).splitlines()[0] if str(exc) else type(exc).__name__
                    self.jobs[key].update(state='error', error=str(exc) if isinstance(exc, ValidationError) else
                                         f'جست‌وجوی سوپرمارکت دیجی‌کالا کامل نشد ({type(exc).__name__}): {detail[:500]}')
                    self.jobs[key].pop('partial', None)

        finally:
            with self.cleanup:
                # A completed older job must not clear a newer job's closing flag.
                if key in self.jobs:
                    self.closing = False
                    self.cleanup.notify_all()

    def status(self, key, revision=None):
        with self.lock:
            if key not in self.jobs:
                raise ValidationError('جست‌وجو پیدا نشد؛ دوباره شروع کنید.')
            job = dict(self.jobs[key])
            if str(job.get('partial', {}).get('revision')) == revision:
                job.pop('partial', None)
            return job

    def cancel(self, key):
        if not isinstance(key, str) or len(key) != 32:
            raise ValidationError('شناسهٔ جست‌وجو معتبر نیست.')
        with self.lock:
            if key in self.jobs and self.jobs[key]['state'] == 'running':
                self.closing=True
                self.jobs[key].update(state='cancelled', detail='جست‌وجو متوقف شد.')
                self.jobs[key].pop('partial', None)
        return {'cancelled': True}

    def clear(self):
        with self.lock:
            self._ensure_idle()
            # Remove obsolete local login data only when the user requests data clearing.
            if self.account_directory.exists():
                shutil.rmtree(self.account_directory)
            self.account_file.unlink(missing_ok=True)
            self.location_file.unlink(missing_ok=True)
            self.location = None
            self.jobs.clear()
        return {'cleared': True}


SCROLL = """() => {let more=false;for(const e of [document.scrollingElement,...document.querySelectorAll('*')])if(e&&e.clientHeight>200&&e.scrollHeight>e.clientHeight+200&&(e===document.scrollingElement||['auto','scroll'].includes(getComputedStyle(e).overflowY))){e.scrollTop+=Math.max(400,e.clientHeight*.8);more ||= e.scrollTop+e.clientHeight<e.scrollHeight-20;}return more;}"""
SCROLL_TOP = """() => {for(const e of [document.scrollingElement,...document.querySelectorAll('*')])if(e&&e.clientHeight>200&&e.scrollHeight>e.clientHeight+200&&(e===document.scrollingElement||['auto','scroll'].includes(getComputedStyle(e).overflowY)))e.scrollTop=0;}"""

def resource_budget():
    """Start up to thirty pages, retaining memory headroom for the interface."""
    cpu, mb = os.cpu_count() or 1, 512
    try:
        if os.name == 'nt':
            import ctypes
            class Memory(ctypes.Structure):
                _fields_ = [('length', ctypes.c_ulong), ('load', ctypes.c_ulong)] + [(n, ctypes.c_ulonglong) for n in
                    ['total', 'available', 'page_total', 'page_available', 'virtual_total', 'virtual_available', 'extended']]
            m = Memory(); m.length = ctypes.sizeof(m)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):
                mb = m.available // 1048576
        else:
            mb = os.sysconf('SC_AVPHYS_PAGES') * os.sysconf('SC_PAGE_SIZE') // 1048576
    except (AttributeError, ValueError, OSError):
        pass
    workers = min(30, cpu * 2, max(1, (mb - 512) // 256))
    solver = 4 if cpu >= 12 and mb >= 4096 else 3 if cpu >= 8 and mb >= 2048 else 2 if cpu >= 4 and mb >= 1024 else 1
    return {'workers': workers, 'base_carts': 3, 'max_carts': 3 + solver - 1,
            'state_limit': 20000 * solver, 'solve_ms': 200 * solver}


def browse(items, location, report, *, channel=None, page_setup=None, browser_options=None,
           max_stores=0, page_seconds=45, item_seconds=45, workers=None, fee_cache=None):
    import asyncio
    return asyncio.run(_browse(items, location, report, channel=channel, page_setup=page_setup,
        browser_options=browser_options, max_stores=max_stores, page_seconds=page_seconds,
        item_seconds=item_seconds, workers=workers, fee_cache=fee_cache))


class _BrowserUnavailable(ValidationError):
    pass


class _RetailerNetworkDenied(ValidationError):
    pass


def _network_access_denied(message):
    return 'net::ERR_NETWORK_ACCESS_DENIED' in message


async def _browse(items, location, report, *, channel, page_setup, browser_options,
                  max_stores, page_seconds, item_seconds, workers, fee_cache):
    # A browser that launches successfully can still fail to reach the retailer.
    # Preserve explicitly selected executables and every caller-supplied option.
    candidates = [channel] if channel else ([None] if (browser_options or {}).get('executable_path') else ['chrome', 'msedge', None])
    last_denial = None
    last_unavailable = None
    revision = 0

    def emit(**fields):
        nonlocal revision
        if 'partial' in fields:
            revision += 1
            fields['partial'] = {**fields['partial'], 'revision': revision}
        report(**fields)

    for index, candidate in enumerate(candidates):
        if index:
            emit(detail='در حال تلاش با مرورگر دیگر برای اتصال به سوپرمارکت دیجی‌کالا…')
        try:
            return await _browse_channel(items, location, emit, channel=candidate,
                page_setup=page_setup, browser_options=browser_options, max_stores=max_stores,
                page_seconds=page_seconds, item_seconds=item_seconds, workers=workers, fee_cache=fee_cache)
        except _BrowserUnavailable as exc:
            last_unavailable = exc
        except _RetailerNetworkDenied as exc:
            last_denial = exc
    if last_denial is not None:
        raise ValidationError(
            'اتصال مرورگر جست‌وجو به سوپرمارکت دیجی‌کالا مجاز نیست (ERR_NETWORK_ACCESS_DENIED). '
            'دسترسی به www.digikalajet.com را در مرورگر عادی بررسی کنید و در صورت نیاز تنظیمات '
            'فایروال، پروکسی یا VPN را با مدیر شبکه بررسی کنید؛ سپس دوباره تلاش کنید.'
        ) from last_denial
    raise last_unavailable


async def _browse_channel(items, location, report, *, channel, page_setup, browser_options,
                          max_stores, page_seconds, item_seconds, workers, fee_cache):
    import asyncio
    import inspect
    from contextlib import AsyncExitStack, suppress
    from playwright.async_api import async_playwright, Error as BrowserError
    from urllib.parse import parse_qs
    budget = resource_budget()
    worker_ceiling = max(1, min(30, int(workers))) if workers is not None else 30
    if workers is not None:
        budget['workers'] = max(1, min(30, budget['workers'], int(workers)))
    sources = {key: (WEB / file).read_text(encoding='utf-8') for key, file in {
        'reader':'jet-dom.js', 'preference':'jet-location.js', 'checkout':'digikala-checkout.js',
        'navigation':'jet-navigation.js', 'expand':'jet-expand.js', 'fees':'jet-fees.js'}.items()}
    adapters = 'window.CartwiseSearchAdapters={' + ','.join(key+':'+(('()=>('+value+')') if key=='checkout' else '('+value+')') for key,value in sources.items()) + '};'
    metadata_script=(WEB/'retail-types.js').read_text(encoding='utf-8')+(WEB/'jet-catalog.js').read_text(encoding='utf-8')
    worker_script = (WEB / 'auto-planner.js').read_text(encoding='utf-8') + '\n' + (WEB / 'jet-search-task.js').read_text(encoding='utf-8')
    coordinates = f"{location['latitude']}|{location['longitude']}"
    saved = {'location':'ارسال به '+location['address'], 'coordinates':coordinates}
    result = {'source':'digikala-automatic', 'location':saved['location'], 'shipment_type':'on_demand','coordinates':coordinates,
        'items':[], 'checkout_quotes':[], 'fee_checks':[], 'resources':budget}
    entries, pending, aliases, queries = {}, {}, {}, {}
    totals, active_previews = {}, {}
    search_started_at_ms = int(time.time() * 1000)
    preview_revision, preview_signature, last_percent, preparation = 0, None, 0, 2
    preview_dirty, next_preview, preview_products, preview_stores = True, 0, 0, 0
    queue = asyncio.Queue(); quote_keys = set(); scheduled_stores = set(); active_tasks = 0; task_states = {}; ready_workers = set()
    budget.update(search_task_retries=0, search_task_timeouts=0, search_task_failures=0)
    startup_failures, retry_at, startup_errors = {}, {}, {}
    max_startup_attempts = 3
    ever_ready = False
    for item in items:
        query_key=(item['query'],item.get('department','supermarket'),item.get('search_mode','adaptive'))
        if query_key in queries:
            aliases[queries[query_key]].append(item['id']); continue
        queries[query_key] = item['id']; aliases[item['id']] = [item['id']]
        entries[item['id']] = {'id':item['id'], 'products':[], 'error':None, 'searched_departments':[item.get('department','supermarket')]}; pending[item['id']] = 1; totals[item['id']] = 1
        await queue.put({**item, 'kind':'global', 'url':HOME+'search/v2/result?'+urlencode({'q':item['query']})})
    def progress(detail):
        nonlocal preview_revision, preview_signature, last_percent, preview_dirty, next_preview, preview_products, preview_stores
        fractions = {}
        for task in task_states.values():
            if 'item_id' in task:
                fractions[task['item_id']] = fractions.get(task['item_id'], 0) + task.get('fraction', 0)
        work = sum(len(aliases[k]) * (1 if n == 0 else
            .4 * min(1, fractions.get(k, 0)) if totals[k] == 1 else
            .4 + .6 * (totals[k] - 1 - n + fractions.get(k, 0)) / (totals[k] - 1))
            for k, n in pending.items())
        last_percent = max(last_percent, min(99, preparation + int((99-preparation)*work/len(items))))
        extra = {}
        if preview_dirty and time.monotonic() >= next_preview:
            preview_dirty = False; next_preview = time.monotonic() + .5
            partial_rows = {}
            for key, entry in entries.items():
                rows = {json.dumps([p.get('store_type'),p['title'],p.get('store_id'),p.get('store_name'),p.get('product_id') or '',p['regular_price'],p.get('promo_price')]):p for p in entry['products']}
                for item_id, preview in active_previews.values():
                    if item_id == key:
                        for p in preview.get('products', []):
                            identity = json.dumps([p.get('store_type'),p['title'],p.get('store_id'),p.get('store_name'),p.get('product_id') or '',p['regular_price'],p.get('promo_price')])
                            if len(rows)<1000 or identity in rows: rows[identity]=p
                # Evaluate only merged work, not products discovered by active workers.
                partial_rows[key] = {**entry, 'products':list(rows.values()),
                    'checkpoint_complete':pending[key] == 0 and entry['error'] is None and not entry.get('coverage_limited') and bool(entry['products']),
                    'checkpoint_started_at_ms':search_started_at_ms}
            partial_quotes = list(result['checkout_quotes'])
            for _, preview in active_previews.values():
                for quote in preview.get('checkout_quotes', []):
                    if quote not in partial_quotes and len(partial_quotes)<100: partial_quotes.append(quote)
            snapshot = {**result, 'items':[{**partial_rows[queries[(i['query'],i.get('department','supermarket'),i.get('search_mode','adaptive'))]],'id':i['id']} for i in items],
                        'checkout_quotes':partial_quotes, 'requested_items':items}
            signature = json.dumps([snapshot['items'],partial_quotes], sort_keys=True, ensure_ascii=False)
            if signature != preview_signature:
                preview_signature = signature; preview_revision += 1
                extra['partial'] = {**snapshot, 'revision':preview_revision, 'captured_at':datetime.now(timezone.utc).isoformat()}
            preview_products = sum(len(e['products']) for e in partial_rows.values())
            preview_stores = len({p.get('store_name') for e in partial_rows.values() for p in e['products'] if p.get('store_name')})
        report(percent=last_percent, **extra, completed=sum(len(aliases[k]) for k,n in pending.items() if n==0), products=preview_products, stores=preview_stores,
            active_workers=active_tasks,ready_workers=len(ready_workers),worker_limit=budget['workers'],
            starting_workers=sum(t.get('kind')=='startup' for t in task_states.values()),
            unavailable_workers=sum(startup_failures.get(n,0)>=max_startup_attempts for n in range(budget['workers'])),
            tasks=list(task_states.values()), detail=detail)
    progress('آماده‌سازی جست‌وجوی کالاها…')
    driver = async_playwright()
    try:
        engine = await asyncio.wait_for(driver.start(), timeout=20)
    except asyncio.TimeoutError as exc:
        with suppress(Exception):
            await asyncio.wait_for(driver.__aexit__(), timeout=5)
        raise ValidationError('آماده‌سازی جست‌وجو ظرف ۲۰ ثانیه کامل نشد؛ دوباره تلاش کنید.') from exc
    async with AsyncExitStack() as cleanup:
        cleanup.push_async_callback(engine.stop)
        preparation=3; progress('در حال آماده‌سازی جست‌وجوی لیست خرید…')
        try:
            browser = await engine.chromium.launch(headless=True, timeout=15000,
                **({'channel':channel} if channel else {}), **(browser_options or {}))
        except Exception as exc:
            raise _BrowserUnavailable('مرورگر جست‌وجو در دسترس نیست. Chrome یا Edge نصب کنید، یا اجرا کنید: py -m playwright install chromium') from exc
        cleanup.push_async_callback(browser.close)
        context = await asyncio.wait_for(browser.new_context(geolocation={k:location[k] for k in ('latitude','longitude')}), timeout=15)
        preparation=5; progress('در حال بررسی موقعیت تحویل و فروشگاه‌ها…')
        await context.grant_permissions(['geolocation'], origin=HOME)
        await context.add_init_script(script=metadata_script+f'({sources["preference"]})("restore",{json.dumps(saved,ensure_ascii=False)})')
        async def lightweight(route):
            if route.request.resource_type in ('image','media','font'):
                await route.abort()
            else:
                await route.continue_()
        await context.route('**/*', lightweight)
        async def monitor():
            delayed = 0
            while True:
                start = time.monotonic()
                await asyncio.sleep(2)
                delayed = delayed + 1 if time.monotonic() - start > 3.5 else 0
                limit = min(worker_ceiling, resource_budget()['workers'])
                if delayed >= 2:
                    limit = max(1, limit // 2); delayed = 0
                if limit != budget['workers']:
                    budget['workers'] = min(limit, budget['workers'] + 1)
                    progress(f'در حال ادامهٔ بررسی کالاهای لیست خرید…')
                fill_workers()
                # Emit a heartbeat even when a retailer page is waiting for
                # its search input; the service can also observe cancellation.
                if not ready_workers:
                    progress('در انتظار آماده شدن صفحات جست‌وجو…')
                target = min(budget['workers'], max(1, queue.qsize()+active_tasks))
                if not ready_workers and not any(not task.done() for task in worker_tasks.values()) and all(startup_failures.get(n,0)>=max_startup_attempts for n in range(target)):
                    # Only restart the browser before any worker has been ready;
                    # never discard completed searches or retry unrelated errors.
                    if not ever_ready and all(_network_access_denied(startup_errors.get(n, '')) for n in range(target)):
                        raise _RetailerNetworkDenied(next(iter(startup_errors.values())))
                    raise ValidationError('هیچ صفحهٔ جست‌وجویی آماده نشد؛ '+next(iter(startup_errors.values()),'دوباره تلاش کنید.'))

        # Warm independent pages in parallel, bounded by the initial
        # hardware budget. A slow auxiliary page must not block all others.
        startup = asyncio.Semaphore(min(8, worker_ceiling))
        async def run_worker(number):
            nonlocal active_tasks, preparation, preview_dirty, ever_ready
            page = None
            try:
                async with startup:
                    if number >= budget['workers']: return
                    boot = f'boot-{number}'
                    attempt = startup_failures.get(number, 0)
                    task_states[boot] = {'id':boot,'name':f'مرورگر {number+1}','kind':'startup','products':0,
                        'detail':'بارگیری صفحهٔ سوپرمارکت دیجی‌کالا' if not attempt else 'تلاش دوباره برای راه‌اندازی'}
                    progress(task_states[boot]['detail'])
                    try:
                        # Give each attempt one bounded startup window,
                        # rather than two independent 120-second waits.
                        deadline = time.monotonic() + (60 if number==0 and not ready_workers else 30)
                        def remaining():
                            return max(1, int((deadline-time.monotonic())*1000))
                        page = await asyncio.wait_for(context.new_page(), timeout=15)
                        page.set_default_timeout(10000)
                        if page_setup:
                            value = page_setup(page)
                            if inspect.isawaitable(value): await value
                        response = await page.goto(HOME+'user/add-address', wait_until='domcontentloaded', timeout=remaining())
                        if response and response.status >= 400:
                            raise ValidationError(f'پاسخ HTTP {response.status} از سوپرمارکت دیجی‌کالا')
                        task_states[boot]['detail'] = 'در انتظار آماده شدن صفحهٔ سوپرمارکت دیجی‌کالا'
                        progress(task_states[boot]['detail'])
                        await page.locator('#root input[placeholder]').first.wait_for(state='attached', timeout=remaining())
                        await asyncio.wait_for(page.evaluate(adapters + worker_script), timeout=max(.001,remaining()/1000))
                    except (BrowserError, asyncio.TimeoutError, ValidationError) as exc:
                        startup_failures[number] = attempt + 1
                        startup_errors[number] = (str(exc).splitlines()[0] if str(exc) else type(exc).__name__)[:300]
                        retry_at[number] = time.monotonic() + min(8, 2 ** (attempt+1))
                        task_states.pop(boot,None)
                        progress('راه‌اندازی یک صفحه کامل نشد؛ سایر صفحات به جست‌وجو ادامه می‌دهند.')
                        return
                    startup_failures.pop(number,None)
                    retry_at.pop(number,None)
                    startup_errors.pop(number,None)
                task_states.pop(f'boot-{number}', None)
                ready_workers.add(number)
                ever_ready = True
                preparation=8; progress('صفحهٔ سوپرمارکت دیجی‌کالا آمادهٔ جست‌وجو است.')
                while number < budget['workers']:
                    try:
                        task = await asyncio.wait_for(queue.get(), timeout=1)
                    except asyncio.TimeoutError:
                        continue
                    if number >= budget['workers']:
                        queue.put_nowait(task); queue.task_done(); break
                    active_tasks += 1
                    slot=str(id(page)); task_states[slot]={'id':slot,'name':task['name'],'store':task.get('store_name',''),'kind':task['kind'],'item_id':task['id'],'fraction':.05,'products':0,'detail':'در حال دریافت'}
                    try:
                        options = {**task, 'coordinates':coordinates, 'seconds':page_seconds if task['kind']=='store' else item_seconds, 'max_stores':max_stores, 'fee_cache':fee_cache, 'departments':[task.get('department','supermarket')]}
                        await asyncio.wait_for(page.evaluate('(x)=>CartwiseSearchTask.start(x)', options), timeout=30)
                        version = activity = 0
                        started = last_progress = time.monotonic()
                        task_error = None
                        while True:
                            if time.monotonic()-last_progress>=75 or time.monotonic()-started>=180:
                                raise asyncio.TimeoutError('catalogue watchdog')
                            state = await asyncio.wait_for(page.evaluate('(version)=>CartwiseSearchTask.read(version)', version), timeout=30)
                            revision = state.get('preview_revision', 0); next_activity = state.get('activity_revision', 0)
                            if revision != version or next_activity != activity: last_progress = time.monotonic()
                            version, activity = revision, next_activity
                            task_states[slot].update(products=state.get('products',0),detail=state.get('detail',''),fraction=min(.99,state.get('fraction',0)))
                            if state.get('preview'):
                                active_previews[slot]=(task['id'],state['preview']); preview_dirty=True
                            progress('در حال بررسی کالا · '+task['name']+' · '+state.get('detail',''))
                            if state.get('fatal'): raise ValidationError(state['fatal'])
                            if state.get('done'): break
                            await asyncio.sleep(.35)
                        data = state['result']; entry = entries[task['id']]
                        retry = bool(data.get('retryable')) and not task.get('_host_attempt')
                        if retry:
                            budget['search_task_retries'] += 1
                            await queue.put({**task,'_host_attempt':1})
                        elif data.get('retryable'):
                            entry['retryable']=True; budget['search_task_failures'] += 1
                        if data.get('coverage_limited'): entry['coverage_limited']=True
                        if data.get('relevance_limited'): entry['relevance_limited']=True
                        products = data.get('products',[])
                        if task['kind']=='store' and products and not data.get('error') and not task.get('_host_attempt'):
                            entry['products'] = [p for p in entry['products'] if p.get('store_name')!=task['store_name']]
                        seen = {json.dumps([p.get('store_type'),p['title'],p.get('store_id'),p.get('store_name'),p.get('product_id') or '',p['regular_price'],p.get('promo_price')]) for p in entry['products']}
                        for p in products:
                            key=json.dumps([p.get('store_type'),p['title'],p.get('store_id'),p.get('store_name'),p.get('product_id') or '',p['regular_price'],p.get('promo_price')])
                            if key not in seen:
                                if len(entry['products'])<1000: entry['products'].append(p);seen.add(key)
                                else: entry['coverage_limited']=True;entry['error']='سقف حافظهٔ این جست‌وجو رسید؛ نتایج ممکن است کامل نباشند.'
                        if data.get('error') and not retry: entry['error']='؛ '.join(filter(None,[entry['error'],data['error']]))
                        result['fee_checks'].extend(data.get('fee_checks',[]))
                        for q in data.get('checkout_quotes',[]):
                            key=json.dumps({k:v for k,v in q.items() if k!='captured_at'},sort_keys=True)
                            if key not in quote_keys and len(result['checkout_quotes'])<100: quote_keys.add(key);result['checkout_quotes'].append(q)
                        for child in data.get('store_tasks',[]):
                            u=urlsplit(child['url']); params=parse_qs(u.query)
                            if u.scheme!='https' or u.hostname!='www.digikalajet.com' or u.path!='/search/shop' or params.get('q')!=[task['query']]: continue
                            identity=(task['id'],child.get('shop_id'))
                            if identity in scheduled_stores: continue
                            scheduled_stores.add(identity)
                            pending[task['id']]+=1; totals[task['id']]+=1
                            await queue.put({**{k:v for k,v in task.items() if k!='_host_attempt'},**child})
                        fill_workers()
                        if not retry: pending[task['id']]-=1
                        active_previews.pop(slot,None); task_states[slot]['fraction']=0; preview_dirty=True
                        progress('بررسی قیمت‌ها انجام شد · '+task['name'])
                    except (BrowserError, asyncio.TimeoutError) as exc:
                        entry=entries[task['id']]
                        partial=active_previews.get(slot, (None, {}))[1]
                        for product in partial.get('products',[]):
                            if product not in entry['products'] and len(entry['products'])<1000: entry['products'].append(product)
                        for child in partial.get('store_tasks',[]):
                            u=urlsplit(child['url']); params=parse_qs(u.query); identity=(task['id'],child.get('shop_id'))
                            if u.scheme!='https' or u.hostname!='www.digikalajet.com' or u.path!='/search/shop' or params.get('q')!=[task['query']] or identity in scheduled_stores: continue
                            scheduled_stores.add(identity); pending[task['id']]+=1; totals[task['id']]+=1
                            await queue.put({**{k:v for k,v in task.items() if k!='_host_attempt'},**child})
                        if isinstance(exc, asyncio.TimeoutError): budget['search_task_timeouts']+=1
                        if not task.get('_host_attempt'):
                            await queue.put({**task,'_host_attempt':1});budget['search_task_retries']+=1
                        else:
                            entry['error']='؛ '.join(filter(None,[entry['error'],'صفحهٔ فروشگاه در مهلت بررسی پاسخ نداد.']));entry['retryable']=True
                            pending[task['id']]-=1;budget['search_task_failures']+=1
                        preview_dirty=True
                        progress('بررسی یک فروشگاه کامل نشد؛ سایر فروشگاه‌ها بررسی می‌شوند.')
                        return  # retire the broken page; monitor starts a replacement
                    except Exception as exc:
                        if not worker_failure.done(): worker_failure.set_result(exc)
                        raise
                    finally:
                        active_tasks -= 1
                        task_states.pop(slot,None); active_previews.pop(slot,None)
                        queue.task_done()
            finally:
                task_states.pop(f'boot-{number}', None)
                ready_workers.discard(number)
                if page:
                    with suppress(BrowserError, asyncio.TimeoutError): await asyncio.wait_for(page.close(),timeout=10)
        running=[]; worker_tasks={}; worker_failure=asyncio.get_running_loop().create_future()
        def worker_done(task):
            if not task.cancelled():
                exc=task.exception()
                if exc and not worker_failure.done(): worker_failure.set_result(exc)
        def spawn_worker(number):
            task=asyncio.create_task(run_worker(number), name=f'jet-search-{number}')
            worker_tasks[number]=task; running.append(task); task.add_done_callback(worker_done)
        def fill_workers():
            # Do not open thirty expensive pages for one initial query.
            # Store-specific jobs expand the queue and trigger further growth.
            target=min(budget['workers'], max(1, queue.qsize()+active_tasks))
            now=time.monotonic()
            for number in range(target):
                if startup_failures.get(number,0)>=max_startup_attempts or now<retry_at.get(number,0):
                    continue
                if number not in worker_tasks or worker_tasks[number].done():
                    spawn_worker(number)
        fill_workers()
        watcher=asyncio.create_task(monitor())
        join=asyncio.create_task(queue.join())
        try:
            while not join.done():
                done,_=await asyncio.wait({join,watcher,worker_failure},return_when=asyncio.FIRST_COMPLETED)
                if worker_failure in done: raise worker_failure.result()
                if watcher in done: await watcher
            await join
            if worker_failure.done(): raise worker_failure.result()
            result['items']=[{**entries[queries[(i['query'],i.get('department','supermarket'),i.get('search_mode','adaptive'))]],'id':i['id']} for i in items]
            result['captured_at']=datetime.now(timezone.utc).isoformat()
            return result
        finally:
            join.cancel(); watcher.cancel(); worker_failure.cancel()
            for job in running: job.cancel()
            await asyncio.gather(join,watcher,*running,return_exceptions=True)

