package com.mojtababrz.cartoptimizer;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.view.ContextThemeWrapper;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.webkit.WebViewAssetLoader;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Exercise the actual packaged, bridge-free evaluator in a detached Android WebView. */
@RunWith(AndroidJUnit4.class)
public class SmartWatchEvaluatorTest {
    @Test public void packagedEvaluatorRecordsPayableBasketAndMatchingProduct()throws Exception{
        android.app.Instrumentation instrumentation=InstrumentationRegistry.getInstrumentation();
        Context context=instrumentation.getTargetContext();
        AtomicReference<WebView> webRef=new AtomicReference<>();
        AtomicReference<JSONObject> output=new AtomicReference<>();
        AtomicReference<String> error=new AtomicReference<>();
        CountDownLatch finished=new CountDownLatch(1);
        Handler handler=new Handler(Looper.getMainLooper());
        long now=System.currentTimeMillis();
        JSONObject item=new JSONObject().put("name","شیر کم چرب").put("query","شیر کم چرب").put("department","supermarket").put("quantity",1);
        JSONObject product=new JSONObject().put("title","شیر کم چرب ۱ لیتر").put("regular_price",600000).put("promo_price",420000)
            .put("store_name","shop").put("store_id","s").put("store_type","supermarket").put("product_id","milk").put("has_stock",true);
        String captured=java.time.Instant.ofEpochMilli(now).toString();
        JSONObject quote=new JSONObject().put("source","digikala-visible-checkout").put("page_kind","store")
            .put("page_url","https://www.digikalajet.com/search/shop").put("captured_at",captured)
            .put("store_id","s").put("store_name","shop").put("store_type","supermarket").put("notices",new JSONArray())
            .put("fields",new JSONObject().put("delivery_fee",new JSONObject().put("value",30000)).put("service_fee",new JSONObject().put("value",0)));
        JSONObject payload=new JSONObject().put("source","digikala-automatic").put("coordinates","35.75|51.4").put("shipment_type","on_demand")
            .put("captured_at",captured).put("requested_items",new JSONArray().put(new JSONObject(item.toString()).put("id","watch-0")))
            .put("items",new JSONArray().put(new JSONObject().put("id","watch-0").put("products",new JSONArray().put(product))))
            .put("checkout_quotes",new JSONArray().put(quote)).put("resources",new JSONObject().put("state_limit",80000).put("solve_ms",800));
        String script="(()=>{if(window.CartwiseAndroid)return 'unexpected bridge';"
            +"if(!window.CartwiseWatchBackground)return 'not ready';"
            +"let raw=null;const store=CartwiseWatchStore(CartwiseSmartOffers.evaluate,{getItem:()=>raw,setItem:(k,v)=>{raw=v;}});"
            +"const shared={context:'[\"on_demand\",[35.75,51.4]]',items:["+item+"],target:800000};"
            +"store.add({...shared,kind:'basket',label:'Basket',mode:'best',payment:'installments'},'basket');"
            +"store.add({...shared,kind:'product',label:'Milk',unit:'ml'},'milk');"
            +"CartwiseWatchBackground.run(raw,'basket',"+JSONObject.quote(payload.toString())+",'');return 'started';})()";
        try{
            instrumentation.runOnMainSync(()->{
                WebView web=new WebView(new ContextThemeWrapper(context,R.style.AppTheme));webRef.set(web);
                SmartWatchJobService.configureEvaluator(web);
                WebViewAssetLoader loader=SmartWatchJobService.evaluatorLoader(context);
                web.setWebViewClient(new WebViewClient(){
                    @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                        return SmartWatchJobService.evaluatorResponse(loader,request);
                    }
                    @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return !SmartWatchJobService.EVALUATOR.equals(request.getUrl().toString());}
                    @Override public boolean onRenderProcessGone(WebView view,android.webkit.RenderProcessGoneDetail detail){
                        webRef.set(null);view.destroy();error.set("Evaluator renderer lost");finished.countDown();return true;
                    }
                    @Override public void onPageFinished(WebView view,String url){
                        if(!SmartWatchJobService.EVALUATOR.equals(url)||finished.getCount()==0)return;
                        view.evaluateJavascript(script,started->{
                            if(!"\"started\"".equals(started)){error.set("Evaluator did not start: "+started);finished.countDown();return;}
                            handler.post(new Runnable(){
                                @Override public void run(){
                                    if(finished.getCount()==0||webRef.get()==null)return;
                                    view.evaluateJavascript("JSON.stringify(window.CartwiseWatchBackground.result)",raw->{
                                        try{
                                            Object decoded=new JSONTokener(raw).nextValue();
                                            if(decoded==JSONObject.NULL||"null".equals(decoded)){handler.postDelayed(this,250);return;}
                                            output.set(new JSONObject((String)decoded));finished.countDown();
                                        }catch(Exception e){error.set(e.toString());finished.countDown();}
                                    });
                                }
                            });
                        });
                    }
                });
                web.loadUrl(SmartWatchJobService.EVALUATOR);
            });
            assertTrue("Packaged evaluator must finish within its evaluation window",finished.await(45,TimeUnit.SECONDS));
            assertNull(error.get());assertNotNull(output.get());
            JSONObject result=output.get();assertFalse(result.optString("error",""),result.has("error"));assertTrue(result.getBoolean("alert"));
            JSONArray watches=new JSONObject(result.getString("snapshot")).getJSONArray("watches");
            JSONObject basket=watches.getJSONObject(0).getJSONObject("lastAlert"),milk=watches.getJSONObject(1).getJSONObject("lastAlert");
            assertEquals(750000,basket.getLong("amount"));
            assertEquals(300000,basket.getJSONObject("details").getJSONArray("orders").getJSONObject(0).getLong("installment"));
            assertEquals(420000,milk.getLong("amount"));
            assertEquals("شیر کم چرب ۱ لیتر",milk.getJSONObject("details").getJSONObject("line").getString("title"));
        }finally{
            instrumentation.runOnMainSync(()->{handler.removeCallbacksAndMessages(null);WebView web=webRef.getAndSet(null);if(web!=null)web.destroy();});
        }
    }
}
