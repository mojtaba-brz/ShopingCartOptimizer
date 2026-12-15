"""Run exact basket regressions and worker checks in real desktop Chromium."""
from pathlib import Path
import json
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import sync_playwright
from cartoptimizer.server import Handler


def main():
    root = Path(__file__).resolve().parents[1]
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            try:
                page = browser.new_page()
                origin = f'http://127.0.0.1:{server.server_port}'
                names = ('package-size', 'offer-pricing', 'auto-planner', 'checkout',
                         'comparison', 'retail-types', 'basket-planner')
                # Isolate the optimizer from unrelated retailer and app startup work.
                # All scripts and the dedicated worker use the actual loopback server.
                scripts = ''.join(f'<script src="/{name}.js"></script>' for name in names)
                page.route(origin + '/optimizer-test', lambda route: route.fulfill(
                    content_type='text/html', body='<!doctype html>' + scripts))
                page.goto(origin + '/optimizer-test')
                suite = (root / 'android/tests/global-minimum-speed.cjs').read_text(encoding='utf-8')
                page.evaluate('() => {' + suite + '\n}')
                timings = page.evaluate('() => globalThis.runOptimizationRegression()')
                print('Desktop Chromium: three exact-search benchmarks and 128 oracle comparisons passed')
                print(json.dumps(timings, indent=2))
                # Count actual worker construction/termination, compare exact
                # results and progress, and verify cancellation and fallback.
                result = page.evaluate("""async () => {
                    const NativeWorker = globalThis.Worker;
                    let created = 0, terminated = 0, messages = 0, progress = 0, status = 0;
                    class TrackedWorker extends NativeWorker {
                        constructor(url) {
                            super(url);
                            created++;
                            this.addEventListener('message', () => messages++);
                        }
                        terminate() { terminated++; super.terminate(); }
                    }
                    globalThis.Worker = TrackedWorker;
                    const items = [{id:'milk',name:'milk',quantity:1}];
                    const products = [{title:'milk 1 L',store_name:'a',store_id:'a',
                        regular_price:100,promo_price:null}];
                    const quotes = [{source:'digikala-visible-checkout',page_kind:'store',
                        store_id:'a',store_name:'a',page_url:'https://www.digikalajet.com/search/shop',
                        captured_at:new Date().toISOString(),
                        fields:{delivery_fee:{value:20},service_fee:{value:0}},notices:[]}];
                    const args = [items,[{id:'milk',products}],quotes,{},{},
                        {global_store_limit:true}];
                    const local = await CartwiseBasket.solve(...args);
                    const remote = await CartwiseBasket.solveInWorker(...args,()=>false,
                        ()=>progress++,()=>status++);
                    if (local.best?.total !== 120 || remote.best?.total !== local.best.total ||
                        remote.best.order_count !== local.best.order_count ||
                        remote.nodes !== local.nodes || messages === 0 || !progress || !status ||
                        created !== 1 || terminated !== 1)
                        throw Error('Worker result, progress or lifecycle differs from local solver');
                    let cancelled = false;
                    const running = CartwiseBasket.solveInWorker(...args,()=>cancelled);
                    cancelled = true;
                    try { await running; throw Error('Cancellation did not reject'); }
                    catch (e) { if(e.message !== 'cancelled') throw e; }
                    if(created !== 2 || terminated !== 2) throw Error('Cancelled worker was not terminated');
                    globalThis.Worker = class { constructor(){throw Error('disabled');} };
                    const fallback = await CartwiseBasket.solveInWorker(...args);
                    globalThis.Worker = NativeWorker;
                    if(fallback.best?.total !== local.best.total) throw Error('Worker fallback mismatch');
                    return {created,terminated,progress,status,total:remote.best.total};
                }""")
                print('Desktop worker parity, progress, cancellation and fallback:', json.dumps(result))
                # A global cap must use each department's entire frontier,
                # not just its unconstrained winner. Both modes are compared
                # with the serial solver, including larger-package requests.
                multi = page.evaluate("""async () => {
                    const departments = [
                        ['supermarket','a','b','milk','rice',500,400],
                        ['produce','c','d','apple','banana',250,180]
                    ];
                    const items=[], rows=[], quotes=[];
                    for(const [dept,a,b,x,y,extraX,extraY] of departments){
                        for(const [name,prices] of [[x,[100,extraX]],[y,[extraY,100]]]){
                            items.push({id:name,name,quantity:1,department:dept});
                            rows.push({id:name,products:[a,b].map((store,k)=>({
                                title:name+(name==='milk'?' 1 L':' 1 kg'),store_name:store,
                                store_id:store,store_type:dept,regular_price:prices[k],promo_price:null
                            }))});
                        }
                        for(const store of [a,b])quotes.push({
                            source:'digikala-visible-checkout',page_kind:'store',store_id:store,
                            store_name:store,store_type:dept,
                            page_url:'https://www.digikalajet.com/search/shop',
                            captured_at:new Date().toISOString(),
                            fields:{delivery_fee:{value:20},service_fee:{value:0}},notices:[]
                        });
                    }
                    const normalize=result=>JSON.stringify(result,(key,value)=>
                        key==='elapsed_ms'?undefined:
                        value&&typeof value==='object'&&!Array.isArray(value)?
                        Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value);
                    let parallel=0,progress=0;
                    const args=[items,rows,quotes,{},{},{
                        global_store_limit:true,preferred_store_mode:'three',
                        selected_stores:['supermarket|id:a','produce|id:c']
                    }];
                    const serial=await CartwiseBasket.solve(...args);
                    const remote=await CartwiseBasket.solveInWorker(...args,()=>false,
                        ()=>progress++,s=>{if(s.parallel_group)parallel++});
                    if(normalize(serial)!==normalize(remote) ||
                        remote.best?.total!==480 || remote.three?.total!==540 ||
                        remote.two?.total!==820 || remote.single!==null ||
                        remote.selected?.total!==820 || !progress)
                        throw Error('Parallel department frontier or selected-store result mismatch');
                    if(navigator.hardwareConcurrency>1&&!parallel)
                        throw Error('Expected actual nested department worker progress');
                    return {cores:navigator.hardwareConcurrency,parallel,progress,
                        best:remote.best.total,three:remote.three.total,two:remote.two.total};
                }""")
                print('Desktop parallel department frontier parity:', json.dumps(multi))
                benchmark = (root / 'tests/large_optimizer_benchmark.js').read_text(encoding='utf-8')
                page.evaluate('() => {' + benchmark + '\n}')
                for n, single in ((10, False), (20, False), (30, False), (10, True)):
                    result = page.evaluate("""async ({n,single}) => {
                        const scenario=CartwiseLargeBenchmark.fixture(n,single);
                        const modes=['serial',1,2,4], results=[];
                        for(const mode of modes){
                            const row=await CartwiseLargeBenchmark.measure(CartwiseBasket,scenario,mode,3);
                            if(mode!== 'serial' && mode>1 && !single &&
                                navigator.hardwareConcurrency>1 && !row.parallel_events)
                                throw Error('Parallel worker execution not observed');
                            if((mode===1||single)&&row.parallel_events)
                                throw Error('Unexpected nested worker execution');
                            results.push(row);
                        }
                        return {scenario:scenario.name,items:n,offers:scenario.offers,
                            departments:scenario.departments,hardware:navigator.hardwareConcurrency,
                            expected:scenario.expected,results};
                    }""", {'n': n, 'single': single})
                    print('LARGE_BENCHMARK ' + json.dumps(result), flush=True)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == '__main__':
    main()
