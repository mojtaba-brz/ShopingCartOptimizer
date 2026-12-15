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
                        global_store_limit:true,preferred_store_mode:'three',optimizer_workers:2,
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
                            if(mode!== 'serial' && mode>1 &&
                                navigator.hardwareConcurrency>1 && !row.parallel_events)
                                throw Error('Parallel worker execution not observed');
                            if(mode===1&&row.parallel_events)
                                throw Error('Unexpected nested worker execution');
                            results.push(row);
                        }
                        return {scenario:scenario.name,items:n,offers:scenario.offers,
                            departments:scenario.departments,hardware:navigator.hardwareConcurrency,
                            expected:scenario.expected,results};
                    }""", {'n': n, 'single': single})
                    print('LARGE_BENCHMARK ' + json.dumps(result), flush=True)
                realistic = (root / 'tests/realistic_optimizer_benchmark.js').read_text(encoding='utf-8')
                page.evaluate('() => {' + realistic + '\n}')
                for single in (True, False):
                    result = page.evaluate("""async single => {
                        const bench=CartwiseRealisticBenchmark, scenario=bench.fixture(single);
                        const serial=await bench.measure(CartwiseBasket,scenario,'serial',5);
                        const expected=serial.projection;
                        const expectedTotal=single?9330800:13842600;
                        if(expected.best.total!==expectedTotal)throw Error('Historical realistic cost changed');
                        const measurements=[serial];
                        for(const count of [1,2,4])
                            measurements.push(await bench.measure(CartwiseBasket,scenario,count,5,expected));
                        const resources={...scenario.args[5],optimizer_workers:1,optimizer_reuse_worker:true};
                        const edited=bench.edit(scenario);
                        const coldArgs=scenario.args.slice();coldArgs[5]=resources;
                        const editArgs=edited.args.slice();editArgs[5]=resources;
                        let status;
                        await CartwiseBasket.solveInWorker(...coldArgs,()=>false,()=>{},s=>status=s);
                        const start=performance.now();
                        const result=await CartwiseBasket.solveInWorker(...editArgs,()=>false,()=>{},s=>status=s);
                        const incremental_ms=performance.now()-start;
                        const fresh=await CartwiseBasket.solve(...edited.args);
                        bench.verify(result,edited,bench.projection(fresh));
                        if(result.best.total!==(single?10805800:15317600))throw Error('Historical edit cost changed');
                        if(!single&&status.reused_sections!==3)throw Error('Unchanged departments not reused');
                        const unchanged=await CartwiseBasket.solveInWorker(...editArgs,()=>false,()=>{},s=>status=s);
                        bench.verify(unchanged,edited,bench.projection(fresh));
                        if(status.reused_sections!==(single?1:4)||status.checked!==0)
                            throw Error('Exact incremental reuse failed');
                        const changed=editArgs.slice();
                        changed[2]=changed[2].map((q,i)=>i===0?{...q,fields:{...q.fields,delivery_fee:{value:300000}}}:q);
                        const feeResult=await CartwiseBasket.solveInWorker(...changed);
                        const feeFresh=await CartwiseBasket.solve(...changed.slice(0,5),edited.args[5]);
                        bench.verify(feeResult,{...edited,args:changed},bench.projection(feeFresh));
                        return {name:scenario.name,items:scenario.items,offers:scenario.offers,
                            hardware:navigator.hardwareConcurrency,measurements,incremental_ms,
                            edited_cost:result.best.total};
                    }""", single)
                    print('REALISTIC_BENCHMARK ' + json.dumps(result), flush=True)
                page.evaluate("""() => {
                    const cmp=CartwiseComparison,item={id:'expiry',name:'شیر',quantity:1};
                    const now=Date.now, timestamp=now();
                    const row={title:'شیر 1 لیتر',product_id:'expiry',store_name:'a',store_id:'a',
                        regular_price:100,promo_price:30,amazing:true,post_amazing_price:80,
                        post_amazing_verified:true,amazing_expires_at:timestamp+5000};
                    try {
                        Date.now=()=>timestamp;
                        const first=cmp.preparedOptions(item,[row]);
                        if(first[0].unit_price!==30)throw Error('Initial promotional price mismatch');
                        first[0].size.value=5;
                        if(cmp.preparedOptions(item,[row])[0].size.value!==1000)throw Error('Cache leaked a mutable package');
                        Date.now=()=>timestamp+6000;
                        if(cmp.preparedOptions(item,[row])[0].unit_price!==80)throw Error('Expired promotion stayed cached');
                        row.post_amazing_price=90;
                        if(cmp.preparedOptions(item,[row])[0].unit_price!==90)throw Error('Changed price stayed cached');
                        row.has_stock=false;
                        if(cmp.preparedOptions(item,[row]).length)throw Error('Out-of-stock offer stayed cached');
                    } finally { Date.now=now; }
                }""")
                print('Prepared offer cache expiry, price, stock and copy isolation passed')
                scale = (root / 'tests/catalogue_scale_benchmark.js').read_text(encoding='utf-8')
                page.evaluate('() => {' + scale + '\n}')
                result = page.evaluate('() => CartwiseCatalogueScale.run(CartwiseBasket)')
                print('CATALOGUE_SCALE_BENCHMARK ' + json.dumps(result), flush=True)
                focused = page.evaluate('() => CartwiseCatalogueScale.focusedPromotionProof(CartwiseBasket)')
                print('FOCUSED_PROMOTION_PROOF ' + json.dumps(focused), flush=True)
                convergence = (root / 'tests/convergence_regression.js').read_text(encoding='utf-8')
                page.evaluate('() => {' + convergence + '\n}')
                for name in ('threshold', 'mixed', 'pause'):
                    result = page.evaluate('(name) => CartwiseConvergenceRegression[name](CartwiseBasket)', name)
                    print('CONVERGENCE_' + name.upper() + ' ' + json.dumps(result), flush=True)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == '__main__':
    main()
