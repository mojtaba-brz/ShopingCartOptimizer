package com.mojtababrz.cartoptimizer;

import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.assertEquals;

@RunWith(AndroidJUnit4.class)
public class OfflineSmokeTest {
    private String eval(ActivityScenario<MainActivity> scenario, String javascript) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> value = new AtomicReference<>("");
        scenario.onActivity(activity -> {
            android.view.ViewGroup content = activity.findViewById(android.R.id.content);
            android.view.ViewGroup frame = (android.view.ViewGroup) content.getChildAt(0);
            WebView web = (WebView) frame.getChildAt(0);
            web.evaluateJavascript(javascript, result -> { value.set(result); done.countDown(); });
        });
        assertTrue("JavaScript callback did not arrive", done.await(10, TimeUnit.SECONDS));
        return value.get();
    }
    private void waitFor(ActivityScenario<MainActivity> scenario, String condition) throws Exception {
        long deadline = System.currentTimeMillis() + 30000;
        while (System.currentTimeMillis() < deadline) {
            if ("true".equals(eval(scenario, condition))) return;
            Thread.sleep(200);
        }
        throw new AssertionError("UI condition timed out: " + condition);
    }
    @Test public void savedEditedItemSurvivesBackgroundAndPlannerRendererLoss() throws Exception {
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario,"Boolean(document.documentElement.dataset.uiReady==='true' && window.CartwiseEngine && document.getElementById('items'))");
            eval(scenario,"localStorage.clear();state=initialState();state.items=[{id:'chocolate',name:'شکلات',quantity:1}];save();state.items[0].name='شکلات تلخ';save();true");
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED);
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED);
            waitFor(scenario,"state.items[0].name==='شکلات تلخ'");
            AtomicReference<WebView> old=new AtomicReference<>();
            scenario.onActivity(a->{
                WebView web=RetailerFixtures.browser(a);old.set(web);
                assertTrue(web.getWebViewClient().onRenderProcessGone(web,null));
            });
            waitFor(scenario,"Boolean(document.documentElement.dataset.uiReady==='true' && window.CartwiseEngine && state.items[0] && state.items[0].name==='شکلات تلخ')");
            scenario.onActivity(a->assertTrue(old.get()!=RetailerFixtures.browser(a)));
        }
    }
    @Test public void detachedRetailerRendererIsReplaced() throws Exception {
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            scenario.onActivity(a->{
                RetailerSession.discard();
                WebView old=RetailerSession.acquire(a);
                RetailerSession.release(a,old);
                assertTrue(old.getWebViewClient().onRenderProcessGone(old,null));
                WebView next=RetailerSession.acquire(a);
                assertTrue(old!=next);
                RetailerSession.release(a,next);
                RetailerSession.discard();
            });
        }
    }
    @Test public void retiredShoppingToolsAreNotExposed() throws Exception {
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario,"document.documentElement.dataset.uiReady==='true'");
            waitFor(scenario,"Boolean(document.querySelector('.compact-brand-row .compact-settings'))");
            assertTrue(eval(scenario,"['open-shopping-history','open-collaborative-list','bulk-entry','toggle-entry-count','share-shopping-list','list-budget-input'].every(id=>!document.getElementById(id))").equals("true"));
            assertTrue(eval(scenario,"typeof CartwiseAndroid.shareShoppingList==='undefined' && typeof CartwiseAndroid.takeIncomingShoppingList==='undefined'").equals("true"));
            assertTrue(eval(scenario,"Boolean(window.CartwiseHistoryBackup)").equals("true"));
        }
    }

    @Test public void demoWorksOfflineAndWorkspaceSurvivesRecreation() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario, "Boolean(window.CartwiseEngine && document.getElementById('demo'))");
            eval(scenario, "localStorage.clear();state=initialState();dirty.clear();save();document.getElementById('demo').click();true");
            waitFor(scenario, "document.getElementById('source-badge').textContent.includes('نمونه')");
            eval(scenario, "CartwiseEngine.optimize(state).then(renderPlan);true");
            waitFor(scenario, "document.getElementById('results').textContent.includes('۳۷۵٬۰۰۰')");
            assertTrue(eval(scenario, "document.getElementById('results').textContent.includes('بهینه')").equals("true"));
            scenario.recreate();
            waitFor(scenario, "Boolean(document.getElementById('source-badge') && document.getElementById('source-badge').textContent.includes('نمونه'))");
            assertTrue(eval(scenario, "document.querySelectorAll('.item-row').length === 3").equals("true"));
        }
    }
    @Test public void liveImportAddsPricesChecksFeesAndSurvivesRecreation() throws Exception {
        try (ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario,"Boolean(window.CartwiseLive && document.getElementById('live-location-button'))");
            eval(scenario,"localStorage.clear();state=initialState();state.items=[{id:'milk',name:'شیر',quantity:1}];dirty.clear();save();true");
            eval(scenario,"window.dispatchEvent(new CustomEvent('cartwise:live',{detail:{source:'digikala-live-page',captured_at:new Date().toISOString(),location:'ارسال به ونک',shipment_type:'scheduled',page_url:'https://www.digikalajet.com/search/shop',item_id:'milk',products:[{title:'شیر یک لیتری',regular_price:1650000,promo_price:1353000}]}}));true");
            waitFor(scenario,"document.querySelectorAll('[data-live-add]').length===1");
            eval(scenario,"document.querySelector('[data-live-add]').click();true");
            assertTrue(eval(scenario,"state.offers.length===1 && state.offers[0].promo_price===1353000 && state.offers[0].stock===1").equals("true"));
            assertTrue(eval(scenario,"CartwiseLive.checkBeforeOptimize(state).includes('delivery and order rules')").equals("true"));
            eval(scenario,"showTab('rules');document.getElementById('store-edit').value=state.offers[0].store_id;document.getElementById('store-edit').dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('store-form').elements.delivery_fee.value='10000';document.getElementById('live-fees-checked').checked=true;document.getElementById('store-form').requestSubmit();true");
            waitFor(scenario,"state.stores.find(s=>s.id===state.offers[0].store_id).delivery_fee===100000 && !dirty.size");
            eval(scenario,"CartwiseEngine.optimize(state).then(renderPlan);true");
            waitFor(scenario,"document.getElementById('results').textContent.includes('۱۴۵٬۳۰۰')");
            scenario.recreate();
            waitFor(scenario,"Boolean(window.CartwiseLive && state.offers.length===1 && document.getElementById('live-location').textContent.includes('ونک'))");
            assertTrue(eval(scenario,"!CartwiseLive.checkBeforeOptimize(state)").equals("true"));
            eval(scenario,"window.dispatchEvent(new CustomEvent('cartwise:live',{detail:{source:'digikala-live-page',captured_at:new Date().toISOString(),location:'ارسال به آزادی',shipment_type:'scheduled',page_url:'https://www.digikalajet.com/',location_only:true,products:[]}}));true");
            assertTrue(eval(scenario,"state.offers[0].confirmed===false").equals("true"));
        }
    }


    @Test public void packagedOptimizerWorkerMatchesLocalSolver() throws Exception {
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario,"Boolean(window.CartwiseBasket && CartwiseBasket.solveInWorker)");
            eval(scenario, """
                window.workerParity = null;
                (async () => {
                    const NativeWorker = window.Worker;
                    let messages=0, created=0, terminated=0, progress=0, status=0, workerPath='';
                    class TrackedWorker extends NativeWorker {
                        constructor(url) {
                            super(url);
                            workerPath=String(url);
                            created++;
                            this.addEventListener('message', () => messages++);
                        }
                        terminate() { terminated++; super.terminate(); }
                    }
                    window.Worker=TrackedWorker;
                    try {
                        const items=[{id:'milk',name:'milk',quantity:1}];
                        const rows=[{id:'milk',products:[{title:'milk 1 L',store_name:'a',store_id:'a',
                            regular_price:100,promo_price:null}]}];
                        const quotes=[{source:'digikala-visible-checkout',page_kind:'store',
                            store_id:'a',store_name:'a',page_url:'https://www.digikalajet.com/search/shop',
                            captured_at:new Date().toISOString(),
                            fields:{delivery_fee:{value:20},service_fee:{value:0}},notices:[]}];
                        const args=[items,rows,quotes,{},{},{global_store_limit:true,optimizer_workers:1}];
                        const local=await CartwiseBasket.solve(...args);
                        const remote=await CartwiseBasket.solveInWorker(...args,()=>false,()=>progress++,()=>status++);
                        const passed=local.best?.total===120 && remote.best?.total===local.best.total &&
                            remote.best.order_count===local.best.order_count && remote.nodes===local.nodes &&
                            messages>0 && progress>0 && status>0 && created===1 && terminated===1 &&
                            workerPath==='/assets/basket-worker.js';
                        window.workerParity={passed,messages,created,terminated,progress,status,workerPath,
                            localTotal:local.best?.total,remoteTotal:remote.best?.total};
                    } finally { window.Worker=NativeWorker; }
                })().catch(error=>{window.workerParity={passed:false,error:String(error)};});
                true
                """);
            waitFor(scenario,"window.workerParity!==null");
            String result=eval(scenario,"JSON.stringify(window.workerParity)");
            assertTrue("Packaged worker parity: "+result, "true".equals(eval(scenario,"workerParity.passed===true")));
        }
    }

    @Test public void bulkOptimizerWorkerStopsSafelyAndRemainsUsable() throws Exception {
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario,"Boolean(window.CartwiseBasket && CartwiseBasket.solveInWorker)");
            eval(scenario, """
                window.bulkResult=null;
                (async()=>{
                    const Original=window.Worker;
                    let messages=0,terminated=0;
                    class Observed extends Original{
                        constructor(url){super(url);this.addEventListener('message',()=>messages++);}
                        terminate(){terminated++;super.terminate();}
                    }
                    window.Worker=Observed;
                    try{
                        const stores=Array.from({length:18},(_,i)=>'shop'+i);
                        const items=[{id:'milk',name:'milk',quantity:11},{id:'pasta',name:'pasta',quantity:1}];
                        const offer=(title,s,p,id)=>({title,store_id:s,store_name:s,store_type:'supermarket',product_id:id,regular_price:p,promo_price:null});
                        const rows=[{id:'milk',products:stores.map((s,i)=>offer('milk 1 L',s,100+i,'milk'+i))},{id:'pasta',products:[offer('pasta 500 g',stores[0],200,'pasta0')]}];
                        const quotes=stores.map(s=>({source:'digikala-visible-checkout',page_kind:'store',store_id:s,store_name:s,store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:20},service_fee:{value:0},minimum_order:{value:1}},notices:[]}));
                        const resources={global_store_limit:true,optimizer_focus_mode:'best',preferred_store_mode:'best',payment_mode:'cash',optimizer_workers:1,optimizer_mixed_memory_budget:12*1024*1024};
                        let status,progress=0;
                        const result=await CartwiseBasket.solveInWorker(items,rows,quotes,{},{},resources,()=>false,()=>progress++,s=>status=s);
                        const exact=await CartwiseBasket.solveInWorker(items,[{...rows[0],products:rows[0].products.slice(0,2)},rows[1]],quotes,{},{},resources);
                        const milk=result.best?.picks.filter(p=>p.item_id==='milk').reduce((n,p)=>n+p.quantity,0);
                        window.bulkResult={passed:result.memory_limited===true&&result.bounded===true&&result.best?.complete===true&&milk===11&&status.phase==='memory-limited'&&status.proof_method!=='certified'&&result.proven_modes===undefined&&exact.best?.total===1320&&!exact.bounded&&messages>0&&progress>0&&terminated===2,messages,terminated,progress,milk,bounded:result.bounded,status:status.phase,exact:exact.best?.total};
                    }finally{window.Worker=Original;}
                })().catch(error=>{window.bulkResult={passed:false,error:String(error)};});
                true
                """);
            waitFor(scenario,"window.bulkResult!==null");
            assertTrue("Bulk worker: "+eval(scenario,"JSON.stringify(window.bulkResult)"),"true".equals(eval(scenario,"bulkResult.passed===true")));
        }
    }

    private static String diagnosticChecksum(String value){int hash=0x811c9dc5;for(int i=0;i<value.length();i++)hash=(hash^value.charAt(i))*16777619;return String.format(java.util.Locale.ROOT,"%08x",hash);}

    @Test public void rendererLossRestoresFreshIncumbentWithoutStartingSearch() throws Exception {
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario,"document.documentElement.dataset.uiReady==='true' && Boolean(window.CartwiseRecoverPlanner)");
            scenario.onActivity(a->new DeliveryChoice(a).rememberJet("ارسال به ونک","35.75|51.4"));
            eval(scenario, """
                localStorage.clear();state=initialState();state.items=[{id:'milk',name:'شیر',quantity:11},{id:'pasta',name:'ماکارونی',quantity:1}];save();
                const d=JSON.parse(CartwiseAndroid.savedDelivery());
                const submitted=state.items.map(i=>({...i,query:CartwiseComparison.query(i.name)||i.name,department:CartwiseTypes.item(i)}));
                const product=(title,id,price)=>({title,product_id:id,store_name:'shop',store_id:'s',store_type:'supermarket',regular_price:price,promo_price:null});
                const quote={source:'digikala-visible-checkout',page_kind:'store',store_id:'s',store_name:'shop',store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:20},service_fee:{value:0}},notices:[]};
                window.CartwiseAcceptSearchResult({source:'digikala-automatic',...d,captured_at:new Date().toISOString(),requested_items:submitted,items:[{id:'milk',products:[product('شیر 1 لیتر','m',100)]},{id:'pasta',products:[product('ماکارونی 500 گرم','p',200)]}],checkout_quotes:[quote]});
                true
                """);
            waitFor(scenario,"Boolean(localStorage.getItem('cartwise.optimizer-recovery.v1') && document.querySelector('.store-basket') && document.getElementById('results').getAttribute('aria-busy')==='false')");
            String total=eval(scenario,"document.querySelector('.summary-price strong').textContent");
            scenario.onActivity(a->{WebView web=RetailerFixtures.browser(a);assertTrue(web.getWebViewClient().onRenderProcessGone(web,null));});
            waitFor(scenario,"Boolean(document.documentElement.dataset.uiReady==='true' && document.querySelector('#renderer-recovery [data-retry-recovered]'))");
            assertTrue("Recovered price must match the saved incumbent",total.equals(eval(scenario,"document.querySelector('.summary-price strong').textContent")));
            assertTrue("Renderer recovery must not automatically restart the proof","true".equals(eval(scenario,"document.getElementById('results').getAttribute('aria-busy')==='false'")));
            // The real native clipboard bridge must receive the reconstructed
            // report, without requiring the failed worker's in-memory input.
            eval(scenario,"document.querySelector('#renderer-recovery [data-copy-proof]').click();true");
            waitFor(scenario,"Boolean(document.getElementById('diagnostic-copy-parts') || document.getElementById('diagnostic-export-status')?.dataset.state==='copied')");
            // Read native clipboard entries and reconstruct bounded multipart reports.
            java.util.concurrent.atomic.AtomicReference<String> clipText=new java.util.concurrent.atomic.AtomicReference<>();
            Runnable readClipboard=()->scenario.onActivity(a->{
                android.content.ClipboardManager clipboard=a.getSystemService(android.content.ClipboardManager.class);
                android.content.ClipData clip=clipboard.getPrimaryClip();
                assertTrue("Report must exist in the actual Android clipboard",clip!=null&&clip.getItemCount()==1);
                clipText.set(clip.getItemAt(0).getText().toString());
            });
            int parts=Integer.parseInt(eval(scenario,"Number(document.getElementById('diagnostic-copy-parts')?.dataset.total||0)"));
            String raw;
            if(parts==0){readClipboard.run();raw=clipText.get();}
            else{
                StringBuilder payload=new StringBuilder();String reportId=null,digest=null;int length=0;
                for(int n=1;n<=parts;n++){
                    if(n>1)eval(scenario,"document.querySelector('[data-diagnostic-next]').click();true");
                    eval(scenario,"document.getElementById('diagnostic-export-status').dataset.state='info';document.querySelector('[data-diagnostic-copy]').click();true");
                    waitFor(scenario,"document.getElementById('diagnostic-export-status').dataset.state==='copied'");
                    readClipboard.run();String part=clipText.get();
                    assertTrue("Clipboard envelope exceeds safe UTF-8 limit",part.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=3800);
                    org.json.JSONObject envelope=new org.json.JSONObject(part);
                    assertEquals("sabadchin-report-part-v2",envelope.getString("schema"));
                    assertEquals(n,envelope.getInt("part"));assertEquals(parts,envelope.getInt("total"));
                    if(n==1){reportId=envelope.getString("id");digest=envelope.getString("digest");length=envelope.getInt("length");}
                    assertEquals(reportId,envelope.getString("id"));assertEquals(digest,envelope.getString("digest"));
                    String piece=envelope.getString("payload");assertEquals(envelope.getString("part_digest"),diagnosticChecksum(piece));payload.append(piece);
                }
                raw=payload.toString();assertEquals(length,raw.length());assertEquals(digest,diagnosticChecksum(raw));
            }
            org.json.JSONObject report=new org.json.JSONObject(raw);
            assertTrue(report.getInt("schema")==1&&report.getBoolean("reconstructed"));
            assertEquals(11,report.getJSONArray("args").getJSONArray(0).getJSONObject(0).getInt("quantity"));
            assertTrue("No delivery address in the diagnostic",!raw.contains("ارسال به ونک")&&!raw.contains("35.75|51.4"));

            eval(scenario,"document.querySelector('[data-retry-recovered]').click();true");
            waitFor(scenario,"Boolean(!document.getElementById('renderer-recovery') && document.querySelector('.store-basket') && document.getElementById('results').getAttribute('aria-busy')==='false')");
            scenario.onActivity(a->assertTrue("No native search needed for a fresh catalogue",!DigikalaActivity.inlineSearchActive()&&!SearchForegroundService.isActive()));
        }
    }

    @Test public void packageContentsAndAmazingQuotaUseSharedBundledCode() throws Exception {
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario,"Boolean(window.CartwisePackages && window.CartwisePricing && window.CartwiseBasket)");
            assertTrue(eval(scenario,"CartwisePackages.measure('دستمال کاغذی 200 برگ دولا بسته 10 عددی').value===2000 && CartwisePackages.amount('تن ماهی 180 گرمی بسته 3 عددی').value===540").equals("true"));
            assertTrue(eval(scenario,"(()=>{const i={id:'t',name:'دستمال کاغذی',quantity:3},rows=[{title:'دستمال کاغذی 200 برگ بسته 10 عددی',regular_price:100,promo_price:null},{title:'دستمال کاغذی 200 برگ بسته 3 عددی',regular_price:500,promo_price:null}];return CartwiseComparison.plan(i,rows).consumer_total===3 && CartwiseComparison.plan(i,[rows[0]])===null && CartwiseComparison.plan(i,rows,CartwiseComparison.key(rows[0])).consumer_total===10;})()").equals("true"));
            eval(scenario,"window.unitResult=null;CartwiseBasket.solve([{id:'r',name:'برنج 1 کیلوگرم',quantity:1}],[{id:'r',products:[{title:'برنج 1 کیلوگرم',store_name:'الف',store_id:'a',regular_price:100,promo_price:null},{title:'برنج 2 کیلوگرم',store_name:'الف',store_id:'a',regular_price:150,promo_price:null}]}]).then(r=>window.unitResult=r);true");
            waitFor(scenario,"window.unitResult!==null");
            assertTrue(eval(scenario,"['single','two','three'].every(k=>unitResult[k].picks[0].total===1000 && unitResult[k].total===100)").equals("true"));
            assertTrue(eval(scenario,"CartwiseAuto.estimated({regular_price:100,promo_price:80},3)===240").equals("true"));
            eval(scenario,"window.quotaResult=null;CartwiseBasket.solve([{id:'x',name:'کالا',quantity:3}],[{id:'x',products:[{title:'کالا',store_name:'الف',store_id:'a',store_type:'supermarket',regular_price:150,promo_price:10,amazing:true,post_amazing_price:100,post_amazing_verified:true}]}],[],{},{},{repeat_orders:false}).then(r=>window.quotaResult=r.best);true");
            waitFor(scenario,"window.quotaResult!==null");
            assertTrue(eval(scenario,"quotaResult.total===210 && quotaResult.picks[0].amazing_quantity===1 && quotaResult.picks[0].base_quantity===2").equals("true"));
            eval(scenario,"window.provisionalQuota=null;CartwiseBasket.solve([{id:'x',name:'کالا',quantity:3}],[{id:'x',products:[{title:'کالا',store_name:'الف',store_id:'a',store_type:'supermarket',regular_price:150,promo_price:10,amazing:true,post_amazing_price:100,post_amazing_verified:true}]}]).then(r=>window.provisionalQuota=r);true");
            waitFor(scenario,"window.provisionalQuota!==null");
            assertTrue(eval(scenario,"provisionalQuota.bounded && provisionalQuota.repeat_unproven && provisionalQuota.best.unknown_fees===3 && provisionalQuota.best.total===30 && provisionalQuota.best.carts.every(c=>c.amazing_used===1)").equals("true"));
            eval(scenario,"window.repeatedResult=null;CartwiseBasket.solve([0,1,2].map(n=>({id:'g'+n,name:'کالا'+n,quantity:1})),[0,1,2].map(n=>({id:'g'+n,products:[{title:'کالا'+n,product_id:'p'+n,store_id:'a',store_name:'الف',store_type:'supermarket',regular_price:100,promo_price:10,amazing:true,post_amazing_price:80,post_amazing_verified:true}]})),[{source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),store_id:'a',store_name:'الف',store_type:'supermarket',fields:{delivery_fee:{value:5},service_fee:{value:0},packaging_fee:{value:3}},notices:[]}]).then(r=>window.repeatedResult=r.single);true");
            waitFor(scenario,"window.repeatedResult!==null");
            assertTrue(eval(scenario,"repeatedResult.store_count===1 && repeatedResult.order_count===2 && repeatedResult.total===46 && repeatedResult.picks.every(p=>p.quantity===1 && p.amazing_quantity===1) && repeatedResult.carts.every(c=>c.delivery_fee===5 && c.extra_fees.packaging_fee===3)").equals("true"));
        }
    }

}
