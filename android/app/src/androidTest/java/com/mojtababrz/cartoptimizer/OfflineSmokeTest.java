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
    @Test public void shoppingHistoryLoadsFromBundledAssetsAndPersistsOnlyExplicitRecords() throws Exception {
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario,"document.documentElement.dataset.uiReady==='true'");
            assertTrue("History script must load from the Android asset origin",eval(scenario,"Boolean(document.getElementById('open-shopping-history'))").equals("true"));
            eval(scenario,"localStorage.removeItem('cartwise.shopping-history.v1');CartwiseAndroid.saveShoppingHistory('[]');state=initialState();state.items=[{id:'milk',name:'شیر',quantity:2,department:'supermarket'}];dirty.clear();save();showTab('list');true");
            assertTrue(eval(scenario,"JSON.parse(CartwiseAndroid.savedShoppingHistory()).length===0").equals("true"));
            try {
                eval(scenario,"document.getElementById('open-shopping-history').click();document.getElementById('history-paid').value='12345';document.getElementById('history-save').requestSubmit();true");
                waitFor(scenario,"(()=>{const entries=JSON.parse(CartwiseAndroid.savedShoppingHistory()||'[]');return entries.length===1 && entries[0].paid===12345 && entries[0].items[0].name==='شیر' && entries[0].items[0].quantity===2})()");
                assertTrue("Initial record must render: "+eval(scenario,"JSON.stringify({status:document.getElementById('history-status').textContent,open:document.getElementById('shopping-history').open,rows:document.querySelectorAll('#history-rows article').length,ua:navigator.userAgent})"),eval(scenario,"document.getElementById('shopping-history').open && document.querySelectorAll('#history-rows article').length===1").equals("true"));
                assertTrue("Unexpected fields must be refused without modifying history",eval(scenario,"(()=>{const raw=CartwiseAndroid.savedShoppingHistory(),rows=JSON.parse(raw);rows[0].address='not permitted';return !CartwiseAndroid.saveShoppingHistory(JSON.stringify(rows)) && CartwiseAndroid.savedShoppingHistory()===raw})()").equals("true"));
                assertTrue("Reference-bearing record must persist through the native validator",eval(scenario,"(()=>{const rows=JSON.parse(CartwiseAndroid.savedShoppingHistory());rows[0].reference={mode:'single',currentMode:'two',observedAt:rows[0].time-1000,selected:130000,reference:150000};return CartwiseAndroid.saveShoppingHistory(JSON.stringify(rows));})()").equals("true"));
                assertTrue("Invalid references must not overwrite the valid native record",eval(scenario,"(()=>{const raw=CartwiseAndroid.savedShoppingHistory();for(const bad of [{mode:'two'},{mode:'other'},{observedAt:1},{observedAt:Date.now()+1000},{selected:-1},{reference:1.5},{address:'private'}]){const rows=JSON.parse(raw);Object.assign(rows[0].reference,bad);if(CartwiseAndroid.saveShoppingHistory(JSON.stringify(rows))||CartwiseAndroid.savedShoppingHistory()!==raw)return false;}return true;})()").equals("true"));
                scenario.recreate();
                waitFor(scenario,"document.documentElement.dataset.uiReady==='true'");
                assertTrue("Explicit history must survive native activity recreation",eval(scenario,"(()=>{const rows=JSON.parse(CartwiseAndroid.savedShoppingHistory()||'[]');return rows.length===1 && rows[0].paid===12345 && rows[0].items[0].quantity===2})()").equals("true"));
                assertTrue("Reference estimates must survive recreation without changing actual payment",eval(scenario,"(()=>{const r=JSON.parse(CartwiseAndroid.savedShoppingHistory())[0];return r.paid===12345 && r.reference.mode==='single' && r.reference.currentMode==='two' && r.reference.reference-r.reference.selected===20000})()").equals("true"));
                eval(scenario,"showTab('list');document.getElementById('open-shopping-history').click();true");
                try{waitFor(scenario,"document.getElementById('shopping-history').open && document.querySelectorAll('#history-rows article').length===1 && document.querySelectorAll('#history-reference-summary p').length===3");}
                catch(AssertionError failure){throw new AssertionError("Restored history UI: "+eval(scenario,"JSON.stringify({status:document.getElementById('history-status')?.textContent,open:document.getElementById('shopping-history')?.open,rows:document.querySelectorAll('#history-rows article').length,busy:busy,replaceChildren:typeof Element.prototype.replaceChildren,ua:navigator.userAgent})"),failure);}
            } finally {
                eval(scenario,"document.getElementById('shopping-history')?.close();CartwiseAndroid.saveShoppingHistory('[]');localStorage.removeItem('cartwise.shopping-history.v1');true");
            }
        }
    }

    @Test public void receivedListRequiresReviewAndNativeSchemaRejectsPrivateFields() throws Exception {
        String raw="{\"schema\":\"sabadchin-list-1\",\"items\":[{\"name\":\"fixture\",\"quantity\":2,\"department\":\"bakery\"}]}";
        assertTrue(SharedShoppingList.canonical(raw)!=null);
        assertTrue("Reject trailing or deeply nested content",SharedShoppingList.canonical(raw+"{}")==null&&SharedShoppingList.canonical(new String(new char[2000]).replace('\0','[')+new String(new char[2000]).replace('\0',']'))==null);
        for(String bad:new String[]{raw.replace("\"quantity\":2","\"quantity\":51"),raw.replace("\"quantity\":2","\"quantity\":1.5"),raw.replace("\"quantity\":2","\"quantity\":\"2\""),raw.replace("\"department\":\"bakery\"","\"department\":\"bakery\",\"address\":\"private\""),raw.replace("sabadchin-list-1","unknown"),"not json"})
            assertTrue("Malformed exchange must be rejected",SharedShoppingList.canonical(bad)==null);
        android.content.Intent send=RetailerFixtures.plannerIntent().setAction(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT,raw);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(send)){
            waitFor(scenario,"document.documentElement.dataset.uiReady==='true'");
            scenario.onActivity(activity->{android.content.Intent sanitized=activity.getIntent();assertTrue(android.content.Intent.ACTION_SEND.equals(sanitized.getAction()));assertTrue("text/plain".equals(sanitized.getType()));assertTrue(sanitized.getExtras()==null&&sanitized.getClipData()==null&&sanitized.getData()==null);});
            eval(scenario,"state=initialState();dirty.clear();save();showTab('list');document.getElementById('open-collaborative-list').click();true");
            waitFor(scenario,"document.getElementById('collaborative-list').open");
            assertTrue(eval(scenario,"state.items.length===0 && JSON.parse(document.getElementById('collaborative-list-text').value).items[0].name==='fixture' && document.querySelectorAll('#collaborative-list button')[2].disabled").equals("true"));
            eval(scenario,"document.querySelectorAll('#collaborative-list button')[1].click();document.querySelectorAll('#collaborative-list button')[2].click();true");
            waitFor(scenario,"state.items.length===1 && state.items[0].name==='fixture' && state.items[0].quantity===2 && state.items[0].department==='bakery'");
            assertTrue(eval(scenario,"CartwiseAndroid.takeIncomingShoppingList()===''").equals("true"));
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

    @Test public void packageContentsAndAmazingQuotaUseSharedBundledCode() throws Exception {
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            waitFor(scenario,"Boolean(window.CartwisePackages && window.CartwisePricing && window.CartwiseBasket)");
            assertTrue(eval(scenario,"CartwisePackages.measure('دستمال کاغذی 200 برگ دولا بسته 10 عددی').value===2000 && CartwisePackages.amount('تن ماهی 180 گرمی بسته 3 عددی').value===540").equals("true"));
            assertTrue(eval(scenario,"(()=>{const i={id:'t',name:'دستمال کاغذی',quantity:3},rows=[{title:'دستمال کاغذی 200 برگ بسته 10 عددی',regular_price:100,promo_price:null},{title:'دستمال کاغذی 200 برگ بسته 3 عددی',regular_price:500,promo_price:null}];return CartwiseComparison.plan(i,rows).consumer_total===3 && CartwiseComparison.plan(i,[rows[0]])===null && CartwiseComparison.plan(i,rows,CartwiseComparison.key(rows[0])).consumer_total===10;})()").equals("true"));
            eval(scenario,"window.unitResult=null;CartwiseBasket.solve([{id:'r',name:'برنج 1 کیلوگرم',quantity:1}],[{id:'r',products:[{title:'برنج 1 کیلوگرم',store_name:'الف',store_id:'a',regular_price:100,promo_price:null},{title:'برنج 2 کیلوگرم',store_name:'الف',store_id:'a',regular_price:150,promo_price:null}]}]).then(r=>window.unitResult=r);true");
            waitFor(scenario,"window.unitResult!==null");
            assertTrue(eval(scenario,"['single','two','three'].every(k=>unitResult[k].picks[0].total===2000 && unitResult[k].total===150)").equals("true"));
            assertTrue(eval(scenario,"CartwiseAuto.estimated({regular_price:100,promo_price:80},3)===240").equals("true"));
            eval(scenario,"window.quotaResult=null;CartwiseBasket.solve([{id:'x',name:'کالا',quantity:3}],[{id:'x',products:[{title:'کالا',store_name:'الف',store_id:'a',store_type:'supermarket',regular_price:150,promo_price:10,amazing:true,post_amazing_price:100,post_amazing_verified:true}]}]).then(r=>window.quotaResult=r.best);true");
            waitFor(scenario,"window.quotaResult!==null");
            assertTrue(eval(scenario,"quotaResult.total===210 && quotaResult.picks[0].amazing_quantity===1 && quotaResult.picks[0].base_quantity===2").equals("true"));
            eval(scenario,"window.repeatedResult=null;CartwiseBasket.solve([0,1,2].map(n=>({id:'g'+n,name:'کالا'+n,quantity:1})),[0,1,2].map(n=>({id:'g'+n,products:[{title:'کالا'+n,product_id:'p'+n,store_id:'a',store_name:'الف',store_type:'supermarket',regular_price:100,promo_price:10,amazing:true,post_amazing_price:80,post_amazing_verified:true}]})),[{source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),store_id:'a',store_name:'الف',store_type:'supermarket',fields:{delivery_fee:{value:5},service_fee:{value:0},packaging_fee:{value:3}},notices:[]}]).then(r=>window.repeatedResult=r.single);true");
            waitFor(scenario,"window.repeatedResult!==null");
            assertTrue(eval(scenario,"repeatedResult.store_count===1 && repeatedResult.order_count===2 && repeatedResult.total===46 && repeatedResult.picks.every(p=>p.quantity===1 && p.amazing_quantity===1) && repeatedResult.carts.every(c=>c.delivery_fee===5 && c.extra_fees.packaging_fee===3)").equals("true"));
        }
    }

}
