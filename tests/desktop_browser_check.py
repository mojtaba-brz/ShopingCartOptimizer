"""Exercise the actual Python collector against offline HTTPS retailer fixtures."""
import os
import asyncio
from pathlib import Path
from unittest.mock import patch
from cartoptimizer.desktop import browse


def main():
    root = Path(__file__).resolve().parents[1]
    html = (root / 'android/app/src/androidTest/assets/jet-search.html').read_text(encoding='utf-8')
    html = html.replace('فروشگاه ${', 'فروشگاه‌${')
    html = html.replace("encodeURIComponent('شیر')", "encodeURIComponent(new URLSearchParams(location.search).get('q'))")
    # A cold search document resets the guest point. Address bootstrap + SPA
    # routes must avoid this real retailer behavior rather than accepting it.
    html = """<script>if(location.pathname==='/user/add-address')sessionStorage.setItem('fixture-address-ready','1');else if(!sessionStorage.getItem('fixture-address-ready')){const r=JSON.parse(localStorage.getItem('persist:DKNow'));r.address=JSON.stringify({defaultAddress:{addressAddress:'اشتباه',addressLatitude:36,addressLongitude:52}});localStorage.setItem('persist:DKNow',JSON.stringify(r));}</script>""" + html + """<script>if(location.pathname==='/user/add-address')document.getElementById('root').insertAdjacentHTML('beforeend','<input placeholder="جستجوی آدرس">');</script>"""
    # A route can change while old store cards remain visible. Delayed public
    # responses must settle before a product gets the next merchant's identity.
    html += """<script>const initialRender=render;window.removeEventListener('popstate',initialRender);render=()=>{const route=location.href;fetch('/fixture-delay').then(()=>{if(location.href===route)initialRender()})};window.addEventListener('popstate',render);</script>"""
    async def setup(page, pressure_gate=None):
        async def route(request):
            if request.request.is_navigation_request():
                await request.fulfill(content_type='text/html; charset=utf-8',body=html)
            elif request.request.url.endswith('/fixture-delay'):
                # In the adaptive test keep global searches active until the
                # resource monitor actually applies the simulated pressure.
                if pressure_gate is not None and '/search/v2/result?' in page.url:
                    await asyncio.wait_for(pressure_gate.wait(), timeout=20)
                await asyncio.sleep(1.2)
                await request.fulfill(content_type='application/json',body='{}')
            else:
                await request.fulfill(status=404,body='')
        await page.route('**/*',route)
    progress = []
    result = browse([{'id': 'milk', 'name': 'شیر', 'query': 'شیر', 'quantity': 1}, {'id': 'milk2', 'name': 'شیر 2 لیتر', 'query': 'شیر', 'quantity': 1}],
                    {'latitude': 35.75, 'longitude': 51.4, 'address': 'تهران، ونک'},
                    lambda **data: progress.append(data), page_setup=setup, workers=2,
                    browser_options=({'executable_path': os.environ['CHROMIUM_PATH'], 'args': ['--no-sandbox']}
                                     if os.environ.get('CHROMIUM_PATH') else {}))
    products = result['items'][0]['products']
    assert len(products) > 4, len(products)
    assert {'فروشگاه الف', 'فروشگاه ب'} <= {p['store_name'] for p in products}
    assert any(p['store_name'] == 'فروشگاه ب' and p['regular_price'] == 200 for p in products)
    assert not any(p['store_name']=='فروشگاه الف' and p['regular_price']==200 for p in products), 'Stale store cards were relabelled'
    assert len(result['items'])==2 and len(result['items'][1]['products'])==24
    assert result['resources']['workers']==2
    assert max(x.get('active_workers',0) for x in progress)==2
    assert progress and result['location'] == 'ارسال به تهران، ونک'
    previews = [p['partial'] for p in progress if 'partial' in p]
    assert previews and all('checkpoint_complete' in row for p in previews for row in p['items'])
    assert len({row['checkpoint_started_at_ms'] for p in previews for row in p['items']}) == 1
    assert any(not row['checkpoint_complete'] for p in previews for row in p['items'])
    assert all(not row['checkpoint_complete'] or (not row['error'] and len(row['products']) == 24)
               for p in previews for row in p['items'])
    print('Python desktop collector: verified address + multiple stores + beyond first four results passed')
    # Memory drops while four independent queries are active. Finish their work,
    # retire surplus pages, and drain every queued store task with one worker.
    adaptive_progress = []
    initial = {'workers':4, 'base_carts':3, 'max_carts':6, 'state_limit':80000, 'solve_ms':800}
    pressure_gate = asyncio.Event()
    def resources():
        # Cold pages start concurrently; a slow host may take over two seconds to
        # start all four. Inject pressure only after four active searches have
        # actually been reported, not on the monitor's first timer tick.
        if any(p.get('active_workers') == 4 for p in adaptive_progress):
            pressure_gate.set()
        return {**initial, 'workers':1 if pressure_gate.is_set() else 4}
    async def adaptive_setup(page):
        await setup(page, pressure_gate)
    with patch('cartoptimizer.desktop.resource_budget', side_effect=resources):
        adaptive = browse([{'id':str(n),'name':name,'query':name,'quantity':1} for n,name in enumerate(['شیر','ماست','پنیر','نان'])],
            {'latitude':35.75,'longitude':51.4,'address':'تهران، ونک'},
            lambda **data: adaptive_progress.append(data), page_setup=adaptive_setup,
            browser_options=({'executable_path':os.environ['CHROMIUM_PATH'],'args':['--no-sandbox']}
                             if os.environ.get('CHROMIUM_PATH') else {}))
    assert pressure_gate.is_set(), [(p.get('active_workers'), p.get('starting_workers')) for p in adaptive_progress]
    assert max(x['active_workers'] for x in adaptive_progress) == 4
    assert adaptive['resources']['workers'] == 1
    assert adaptive['resources']['max_carts'] == 6
    assert len(adaptive['items']) == 4
    assert all(len(item['products']) == 24 and not item['error'] for item in adaptive['items']), adaptive['items']
    assert adaptive_progress[-1]['completed'] == 4
    print('Python desktop collector: four parallel searches step down to one without losing store tasks/results')
    # Memory can recover after startup: recreate retired/missing pages and grow
    # beyond the initial one-worker budget without changing the order budget.
    recovery_progress = []
    recovery_gate = asyncio.Event()
    resource_calls = 0
    def recovering_resources():
        nonlocal resource_calls
        resource_calls += 1
        return {**initial, 'workers': 1 if resource_calls == 1 else 4}
    def recovery_report(**data):
        recovery_progress.append(data)
        if data.get('ready_workers', 0) >= 4: recovery_gate.set()
    async def recovery_setup(page):
        await setup(page, recovery_gate)
    with patch('cartoptimizer.desktop.resource_budget', side_effect=recovering_resources):
        growing = browse([{'id':str(n),'name':name,'query':name,'quantity':1} for n,name in enumerate(['شیر','ماست','پنیر','نان'])],
            {'latitude':35.75,'longitude':51.4,'address':'تهران، ونک'}, recovery_report, page_setup=recovery_setup,
            browser_options=({'executable_path':os.environ['CHROMIUM_PATH'],'args':['--no-sandbox']}
                             if os.environ.get('CHROMIUM_PATH') else {}))
    assert recovery_gate.is_set()
    assert max(p.get('ready_workers', 0) for p in recovery_progress) == 4
    assert growing['resources']['workers'] == 4
    assert growing['resources']['max_carts'] == 6
    assert all(len(item['products']) == 24 and not item['error'] for item in growing['items'])
    print('Python desktop collector: one initial worker grows to four ready pages after resource recovery')
    # A transient auxiliary startup failure must not permanently clamp
    # parallelism. Keep healthy searches busy until the failed slot recovers.
    retry_progress = []
    retry_gate = asyncio.Event()
    attempts = {}
    async def flaky_setup(page):
        name = asyncio.current_task().get_name()
        attempts[name] = attempts.get(name, 0) + 1
        await setup(page, retry_gate)
        if name == 'jet-search-1' and attempts[name] == 1:
            await page.route('**/*', lambda route: route.abort('failed'))
    def retry_report(**data):
        retry_progress.append(data)
        if data.get('ready_workers', 0) >= 4:
            retry_gate.set()
    with patch('cartoptimizer.desktop.resource_budget', return_value={**initial,'workers':4}):
        recovered = browse([{'id':str(n),'name':name,'query':name,'quantity':1} for n,name in enumerate(['شیر','ماست','پنیر','نان'])],
            {'latitude':35.75,'longitude':51.4,'address':'تهران، ونک'},
            retry_report, page_setup=flaky_setup,
            browser_options=({'executable_path':os.environ['CHROMIUM_PATH'],'args':['--no-sandbox']}
                             if os.environ.get('CHROMIUM_PATH') else {}))
    assert attempts['jet-search-1'] >= 2, attempts
    assert retry_gate.is_set()
    assert max(p['ready_workers'] for p in retry_progress) == 4
    assert max(p['starting_workers'] for p in retry_progress) >= 3
    assert recovered['resources']['workers'] == 4
    assert all(len(item['products']) == 24 and not item['error'] for item in recovered['items'])
    print('Python desktop collector: transient auxiliary startup failure recovers all four parallel pages')




if __name__ == '__main__':
    main()
