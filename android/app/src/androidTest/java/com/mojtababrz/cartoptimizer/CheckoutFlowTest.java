package com.mojtababrz.cartoptimizer;

import android.app.Activity;
import android.content.Intent;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.Button;
import androidx.test.core.app.ActivityScenario;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.lifecycle.Lifecycle;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class CheckoutFlowTest {
    private WebView browser(Activity a){return RetailerFixtures.browser(a);}
    @Test public void cartReaderReturnsVisibleFeesAndCorrectionsWithoutNativeBridge() throws Exception {
        InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);
        RetailerSession.confirmDelivery("ارسال به تهران، انقلاب","scheduled");
        Intent intent=new Intent(ApplicationProvider.getApplicationContext(),DigikalaActivity.class).putExtra("checkout_only",true);
        try(ActivityScenario<DigikalaActivity> scenario=ActivityScenario.launchActivityForResult(intent)) {
            AtomicReference<String> token=new AtomicReference<>();
            scenario.onActivity(a->token.set(RetailerFixtures.load(browser(a),"https://www.digikalajet.com/cart/",
                "<p>تعداد کالاها ۲</p><div id='root'><p>ارسال به تهران، انقلاب</p><button aria-selected='true'>ارسال زمان‌دار</button><div><p>هزینه ارسال</p><span>۲۵٬۰۰۰</span><img src='/toman.svg' alt='' width='16' height='16'></div><p>هزینه خدمات ۱٬۰۰۰ تومان</p><p>مبلغ قابل پرداخت ۱۳۶٬۰۰۰ تومان</p><p>قیمت کالا تغییر کرده است</p><div><img alt='شیر کم چرب'><span data-testid='cart-item-quantity'>2</span></div></div>")));
            boolean ready=false;
            for(int n=0;n<80&&!ready;n++){
                CountDownLatch done=new CountDownLatch(1);AtomicReference<String> value=new AtomicReference<>();
                scenario.onActivity(a->browser(a).evaluateJavascript("document.querySelector('meta[name=cartwise-fixture]')?.content==="+JSONObject.quote(token.get())+" && typeof CartwiseAndroid==='undefined'",v->{value.set(v);done.countDown();}));
                assertTrue(done.await(5,TimeUnit.SECONDS));ready="true".equals(value.get());if(!ready)Thread.sleep(100);
            }
            assertTrue("Cart fixture loaded and retailer bridge isolated",ready);
            scenario.onActivity(a->{a.findViewById(R.id.retailer_read).performClick();});
            for(int n=0;n<80&&scenario.getState()!=Lifecycle.State.DESTROYED;n++)Thread.sleep(100);
            assertEquals(Lifecycle.State.DESTROYED,scenario.getState());assertEquals(Activity.RESULT_OK,scenario.getResult().getResultCode());
            JSONObject quote=new JSONObject(scenario.getResult().getResultData().getStringExtra("live_data")).getJSONObject("checkout");
            assertEquals(250000,quote.getJSONObject("fields").getJSONObject("delivery_fee").getInt("value"));
            assertEquals(1360000,quote.getJSONObject("fields").getJSONObject("total").getInt("value"));
            assertEquals(2,quote.getJSONArray("cart_items").getJSONObject(0).getInt("quantity"));assertTrue(quote.getBoolean("items_complete"));
            assertTrue(quote.getJSONArray("notices").toString().contains("تغییر"));
        }finally{InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);}
    }
    private void setField(DigikalaActivity a,String field,Object value)throws Exception{
        java.lang.reflect.Field f=DigikalaActivity.class.getDeclaredField(field);f.setAccessible(true);f.set(a,value);
    }
    @Test public void missingCartCallbackPreservesCompletedSearchWithinDeadline() throws Exception {
        android.content.Context context=ApplicationProvider.getApplicationContext();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);
        new DeliveryChoice(context).rememberJet("ارسال به ونک","35.75|51.4");
        Intent intent=new Intent(context,DigikalaActivity.class).putExtra("automatic_items","[{\"id\":\"milk\",\"name\":\"شیر\",\"quantity\":1}]");
        try(ActivityScenario<DigikalaActivity> scenario=ActivityScenario.launchActivityForResult(intent)){
            scenario.onActivity(a->{try{
                java.lang.reflect.Field h=DigikalaActivity.class.getDeclaredField("scanHandler");h.setAccessible(true);
                ((android.os.Handler)h.get(a)).removeCallbacksAndMessages(null);
                RetailerSession.confirmJetDelivery("ارسال به ونک","35.75|51.4");
                setField(a,"locationOnly",false);setField(a,"locationCompleted",true);setField(a,"scanning",true);setField(a,"cartReadStarted",true);
                setField(a,"scanLocation","ارسال به ونک");setField(a,"scanMode","on_demand");setField(a,"scanCoordinates","35.75|51.4");
                setField(a,"autoResults",new org.json.JSONArray().put(new JSONObject().put("id","milk").put("products",new org.json.JSONArray().put(new JSONObject().put("title","شیر یک لیتر")))));
                // Model a completed catalogue search whose cart JavaScript callback never arrives.
                java.lang.reflect.Method arm=DigikalaActivity.class.getDeclaredMethod("armCartTimeout");arm.setAccessible(true);arm.invoke(a);
            }catch(Exception e){throw new AssertionError(e);}});
            for(int n=0;n<280&&scenario.getState()!=Lifecycle.State.DESTROYED;n++)Thread.sleep(100);
            assertEquals("Independent deadline returns the result even without a callback",Lifecycle.State.DESTROYED,scenario.getState());
            assertEquals(Activity.RESULT_OK,scenario.getResult().getResultCode());
            assertTrue(scenario.getResult().getResultData().getBooleanExtra("auto_pending",false));
            String pending=SearchResult.peekPending(context);assertNotNull(pending);assertEquals(pending,SearchResult.peekPending(context));
            SearchResult.acknowledgePending(context,"different");assertTrue(SearchResult.hasPending(context));
            JSONObject result=new JSONObject(pending);SearchResult.acknowledgePending(context,pending);assertFalse(SearchResult.hasPending(context));
            assertFalse(result.has("error"));assertEquals("35.75|51.4",result.getString("coordinates"));
            assertEquals("milk",result.getJSONArray("items").getJSONObject(0).getString("id"));
            assertEquals(1,result.getJSONArray("items").getJSONObject(0).getJSONArray("products").length());
            assertFalse(result.getString("account_notice").isEmpty());
            assertEquals(0,result.getJSONArray("checkout_quotes").length());
        }finally{InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);new DeliveryChoice(context).clear();}
    }
    @Test public void taskTypingUsesFourHundredWordsPerMinuteAndDoesNotRestartUnchangedMessages()throws Exception{
        String value="در حال بررسی کالا";
        long interval=ProgressTyping.characterInterval(value);
        assertTrue(Math.abs(interval*value.codePointCount(0,value.length())-600)<=value.length());
        AtomicReference<android.widget.TextView> view=new AtomicReference<>();AtomicReference<ProgressTyping> typing=new AtomicReference<>();
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())){
            scenario.onActivity(a->{view.set(new android.widget.TextView(a));typing.set(new ProgressTyping(view.get()));typing.get().show(value,true);assertEquals("د",view.get().getText().toString());});
            Thread.sleep(300);
            scenario.onActivity(a->{String before=view.get().getText().toString();assertTrue(before.length()>1&&before.length()<value.length());typing.get().show(value,false);assertEquals(before,view.get().getText().toString());});
            Thread.sleep(1300);
            scenario.onActivity(a->{assertEquals(value,view.get().getText().toString());typing.get().stop();});
        }finally{InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{if(typing.get()!=null)typing.get().stop();});}
    }
    private android.webkit.WebResourceRequest request(String lat,String mode){
        return new android.webkit.WebResourceRequest(){
            public android.net.Uri getUrl(){return android.net.Uri.parse("https://api.digikalajet.ir/first-load/?latitude="+lat+"&longitude=51.4");}
            public boolean isForMainFrame(){return false;}public boolean isRedirect(){return false;}public boolean hasGesture(){return false;}
            public String getMethod(){return "GET";}public java.util.Map<String,String> getRequestHeaders(){return java.util.Collections.singletonMap("shipment-type",mode);}
        };
    }
    @Test public void savedLocationRestoresFromFreshMatchingCatalogAfterRestartButNotChangedCoordinates() {
        android.content.Context context=ApplicationProvider.getApplicationContext();
        new DeliveryChoice(context).clear();RetailerSession.initialize(context);
        RetailerSession.observe(request("35.7","scheduled"));RetailerSession.confirmDelivery("ارسال به تهران، انقلاب","scheduled");
        InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);
        assertEquals("",RetailerSession.deliveryLocation());RetailerSession.observe(request("35.7","scheduled"));
        assertEquals("ارسال به تهران، انقلاب",RetailerSession.deliveryLocation());
        InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);
        RetailerSession.observe(request("35.8","scheduled"));assertEquals("",RetailerSession.deliveryLocation());
        RetailerSession.changingLocation();RetailerSession.observe(request("35.7","scheduled"));assertEquals("",RetailerSession.deliveryLocation());
        InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);new DeliveryChoice(context).clear();
    }
}
