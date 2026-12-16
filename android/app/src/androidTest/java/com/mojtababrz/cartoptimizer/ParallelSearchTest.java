package com.mojtababrz.cartoptimizer;

import android.view.ViewGroup;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class ParallelSearchTest {
    private String asset(android.content.Context context,String name)throws Exception{try(java.io.InputStream in=context.getAssets().open(name)){java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1)out.write(b,0,n);return out.toString("UTF-8");}}
    @Test public void productionWorkerLimitReservesMemoryAndHonorsCpuAndPressure(){
        assertEquals(1,SearchBudget.workerLimit(512,8,false));
        assertEquals(2,SearchBudget.workerLimit(768,8,false));
        assertEquals(3,SearchBudget.workerLimit(1024,8,false));
        assertEquals(6,SearchBudget.workerLimit(2048,8,false));
        assertEquals(1,SearchBudget.workerLimit(8192,1,false));
        assertEquals(24,SearchBudget.workerLimit(32768,32,false));
        assertEquals(1,SearchBudget.workerLimit(8192,8,true));
        assertEquals(30,SearchBudget.pressureLimit(512,false));
        assertEquals(2,SearchBudget.pressureLimit(320,false));
        assertEquals(1,SearchBudget.pressureLimit(255,false));
        assertEquals(1,SearchBudget.pressureLimit(8192,true));
        assertEquals(2,SearchBudget.adaptiveLimit(768,8,false,1));
        assertEquals(3,SearchBudget.adaptiveLimit(768,8,false,2));
        assertEquals(4,SearchBudget.adaptiveLimit(500,8,false,4));
        assertEquals(2,SearchBudget.adaptiveLimit(320,8,false,4));
        assertEquals(1,SearchBudget.adaptiveLimit(255,8,false,4));
        assertEquals(1,SearchBudget.adaptiveLimit(8192,1,false,2));
        assertEquals(6,SearchBudget.cpuCeiling(8));
        assertEquals(3,SearchBudget.runtimeLimit(6,0.10,210,1,0));
        assertEquals(5,SearchBudget.runtimeLimit(6,0.60,0,0,0));
        assertEquals(3,SearchBudget.runtimeLimit(6,0.10,0,0,android.os.PowerManager.THERMAL_STATUS_SEVERE));
        assertEquals(6,SearchBudget.runtimeLimit(6,0.10,45,1,0));
        assertEquals(7,SearchBudget.runtimeLimit(6,0.10,5,0,0));
        assertEquals(1,SearchBudget.runtimeLimit(1,0.95,300,4,0));
        assertFalse(SearchBudget.trimRequiresReduction(android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN));
        assertTrue(SearchBudget.trimRequiresReduction(android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW));
        assertTrue(SearchBudget.trimRequiresReduction(android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL));
    }
    @Test public void checkpointsRequireFinishedNonemptyUnwarnedMergedRows()throws Exception{
        JSONObject row=new JSONObject().put("products",new JSONArray().put(new JSONObject())).put("error",JSONObject.NULL);
        assertFalse(JetSearchPool.checkpointComplete(1,row));
        assertTrue(JetSearchPool.checkpointComplete(0,row));
        assertFalse(JetSearchPool.checkpointComplete(0,new JSONObject(row.toString()).put("error","partial")));
        assertFalse(JetSearchPool.checkpointComplete(0,new JSONObject(row.toString()).put("products",new JSONArray())));
        JSONObject absent=new JSONObject(row.toString());absent.remove("error");
        assertFalse(JetSearchPool.checkpointComplete(0,absent));
    }
    @Test public void independentWorkersReadBothItemsAndAllStorePages()throws Exception{runPool(false,false,false);}
    @Test public void detachedViewportCollectsProductsAndFeesWithoutAnActivityOwner()throws Exception{runPool(false,false,false,false,true);}
    @Test public void memoryPressureRetiresWorkersWithoutDroppingStoreTasks()throws Exception{runPool(true,false,false);}
    @Test public void cachedFeesSkipOnlyStorefrontInspections()throws Exception{runPool(false,true,false);}
    @Test public void initialSingleWorkerCanGrowAndCompleteAllStoreTasks()throws Exception{runPool(false,false,true);}
    @Test public void transientPageStartupFailureRecovers()throws Exception{runPool(false,false,false,true);}
    private void runPool(boolean pressure,boolean cached,boolean grow)throws Exception{runPool(pressure,cached,grow,false);}
    private void runPool(boolean pressure,boolean cached,boolean grow,boolean flaky)throws Exception{runPool(pressure,cached,grow,flaky,false);}
    private void runPool(boolean pressure,boolean cached,boolean grow,boolean flaky,boolean detached)throws Exception{
        String html="<!doctype html><meta charset='utf-8'>"+asset(InstrumentationRegistry.getInstrumentation().getContext(),"jet-search.html")+"<script>if(location.pathname==='/user/add-address')document.querySelector('#root').insertAdjacentHTML('beforeend','<input placeholder=\"جستجوی آدرس\">');</script>";
        html+="<script>window.addEventListener('popstate',()=>{if(location.pathname==='/v4/shop')console.info('CartwiseFeesHeader');if(location.pathname==='/search/v2/result'&&window.fixtureGlobalTask!==window.cartwiseTask){window.fixtureGlobalTask=window.cartwiseTask;console.info('CartwiseGlobalQuery')}});</script>";if(grow||flaky)html+="<script>window.addEventListener('popstate',()=>{if(location.pathname==='/v4/shop'&&new URLSearchParams(location.search).get('shopId')==='a')fetch('/fixture-growth-delay').catch(()=>{});});</script>";byte[] bytes=html.getBytes(StandardCharsets.UTF_8);CountDownLatch done=new CountDownLatch(1);AtomicReference<String> error=new AtomicReference<>();AtomicReference<JSONArray> results=new AtomicReference<>();AtomicReference<JSONArray> feeQuotes=new AtomicReference<>();AtomicReference<JSONObject> finalBudget=new AtomicReference<>();java.util.concurrent.atomic.AtomicBoolean reduced=new java.util.concurrent.atomic.AtomicBoolean();AtomicReference<JetSearchPool> pool=new AtomicReference<>();AtomicReference<ViewGroup> frame=new AtomicReference<>();java.util.concurrent.atomic.AtomicInteger headerReads=new java.util.concurrent.atomic.AtomicInteger();java.util.concurrent.atomic.AtomicInteger globalQueries=new java.util.concurrent.atomic.AtomicInteger();java.util.concurrent.atomic.AtomicInteger peak=new java.util.concurrent.atomic.AtomicInteger();java.util.concurrent.atomic.AtomicInteger attempts=new java.util.concurrent.atomic.AtomicInteger(),readyPeak=new java.util.concurrent.atomic.AtomicInteger();
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())){
            scenario.onActivity(a->{try{
                ViewGroup parent=(ViewGroup)((ViewGroup)a.findViewById(android.R.id.content)).getChildAt(0);frame.set(parent);
                String pref=asset(a,"jet-location.js"),point=asset(a,"jet-delivery-point.js"),saved="{location:'ارسال به ونک',coordinates:'35.75|51.4'}";
                String init="("+pref+")('select',"+saved+");("+point+")('35.75|51.4');";
                JSONArray items=new JSONArray("[{id:'m',name:'شیر',query:'شیر',quantity:1,department:'supermarket'},{id:'n',name:'شیر 2 لیتر',query:'شیر',quantity:1,department:'produce'}]");
                JetSearchPool value=new JetSearchPool(detached?a.getApplicationContext():a,detached?null:parent,items,"35.75|51.4",init,new JetSearchPool.Listener(){
                    public void pages(int ready,int starting,int limit,int unavailable){readyPeak.set(Math.max(readyPeak.get(),ready));}
                    public void progress(int c,int p,int s,int n,String detail){peak.set(Math.max(peak.get(),n));if(pressure&&n==2&&reduced.compareAndSet(false,true))pool.get().conserveMemory();}
                    public void preview(JSONArray rows,JSONArray quotes,JSONObject budget){
                        try{for(int i=0;i<rows.length();i++){JSONObject row=rows.getJSONObject(i);
                            assertTrue(row.has("checkpoint_complete"));assertTrue(row.getLong("checkpoint_started_at_ms")>0);
                            if(row.getBoolean("checkpoint_complete")){assertTrue(row.isNull("error"));assertEquals(24,row.getJSONArray("products").length());}
                        }}catch(Exception e){throw new AssertionError(e);}
                    }
                    public void failed(String message){error.set(message);done.countDown();}
                    public void complete(JSONArray items,JSONArray quotes,JSONObject budget){results.set(items);feeQuotes.set(quotes);finalBudget.set(budget);done.countDown();}
                },context->{if(attempts.incrementAndGet()==2&&flaky)throw new IllegalStateException("fixture transient startup failure");WebView web=new WebView(detached?new android.view.ContextThemeWrapper(context,R.style.AppTheme):context);web.getSettings().setCacheMode(android.webkit.WebSettings.LOAD_NO_CACHE);web.setWebChromeClient(new android.webkit.WebChromeClient(){@Override public boolean onConsoleMessage(android.webkit.ConsoleMessage message){if(message.message().equals("CartwiseFeesHeader"))headerReads.incrementAndGet();if(message.message().equals("CartwiseGlobalQuery"))globalQueries.incrementAndGet();if(message.messageLevel()==android.webkit.ConsoleMessage.MessageLevel.ERROR)System.out.println("Fixture worker JS: "+message.message());return true;}});web.setWebViewClient(new WebViewClient(){@Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){if((grow||flaky)&&"/fixture-growth-delay".equals(r.getUrl().getPath()))try{Thread.sleep(6500);}catch(InterruptedException ignored){Thread.currentThread().interrupt();}return r.isForMainFrame()?RetailerFixtures.htmlResponse(bytes):new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));}});return web;},new JSONObject().put("workers",grow?1:2).put("base_carts",3).put("max_carts",4).put("state_limit",40000).put("solve_ms",400),current->reduced.get()?1:2);pool.set(value);if(detached)value.setForeground(false);if(cached)value.useCachedFees(new JSONObject().put("coordinates","35.75|51.4").put("shipment_type","on_demand").put("checks",new JSONArray().put(new JSONObject().put("store_id","a").put("store_type","supermarket").put("captured_at",java.time.Instant.now().toString()).put("observed",true)).put(new JSONObject().put("store_id","b").put("store_type","supermarket").put("captured_at",java.time.Instant.now().toString()).put("observed",true))).toString());value.start();
            }catch(Exception e){error.set(e.toString());done.countDown();}});
            assertTrue("Worker pool completes",done.await(120,TimeUnit.SECONDS));assertNull(error.get());assertEquals(2,results.get().length());assertEquals("Same normalized query across departments is fetched once",1,globalQueries.get());assertEquals("Actual store tasks overlap",2,peak.get());
            if(grow)assertEquals("Initially one worker grows to two",2,finalBudget.get().getInt("workers"));
            if(flaky){assertTrue("Failed auxiliary page retried",attempts.get()>=3);assertEquals("Parallel page capacity recovered",2,readyPeak.get());}
            if(pressure){assertTrue(reduced.get());assertEquals(1,finalBudget.get().getInt("workers"));}else assertEquals(2,finalBudget.get().getInt("workers"));
            assertEquals("Search pressure preserves optimization budget",4,finalBudget.get().getInt("max_carts"));
            for(int i=0;i<2;i++){JSONArray products=results.get().getJSONObject(i).getJSONArray("products");assertEquals(24,products.length());boolean cheap=false;for(int n=0;n<products.length();n++){JSONObject p=products.getJSONObject(n);if(p.getString("store_id").equals("b")&&p.getLong("regular_price")==200)cheap=true;}assertTrue("Later full-store product retained",cheap);}
            if(cached)assertEquals("Cached inspections do not navigate to the storefront",0,headerReads.get());else assertTrue("Inspect both storefronts, with bounded retries",headerReads.get()>=2&&headerReads.get()<=6);
            java.util.Map<String,Long> deliveryFees=new java.util.HashMap<>();
            for(int i=0;i<feeQuotes.get().length();i++){JSONObject quote=feeQuotes.get().getJSONObject(i),field=quote.getJSONObject("fields").optJSONObject("delivery_fee");if(field!=null)deliveryFees.put(quote.getString("store_id"),field.getLong("value"));}
            if(!cached){assertEquals("Current storefront shipping in rials",Long.valueOf(404000),deliveryFees.get("a"));assertEquals(Long.valueOf(429500),deliveryFees.get("b"));}else assertEquals("Cached observations do not acquire a new inspection timestamp",0,finalBudget.get().getJSONArray("fee_checks").length());
            scenario.onActivity(a->assertEquals("Worker views removed after completion",1,frame.get().getChildCount()));
        }finally{InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{if(pool.get()!=null)pool.get().stop();RetailerSession.discard();});}
    }
}
