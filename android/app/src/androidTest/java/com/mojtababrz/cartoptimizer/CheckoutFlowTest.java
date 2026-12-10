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
    @Test public void completedSearchReturnsWithoutAccountBasketRead() throws Exception {
        android.content.Context context=ApplicationProvider.getApplicationContext();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);
        new DeliveryChoice(context).rememberJet("ارسال به ونک","35.75|51.4");
        Intent intent=new Intent(context,DigikalaActivity.class).putExtra("automatic_items","[{\"id\":\"milk\",\"name\":\"شیر\",\"quantity\":1}]");
        try(ActivityScenario<DigikalaActivity> scenario=ActivityScenario.launchActivityForResult(intent)){
            scenario.onActivity(a->{try{
                java.lang.reflect.Field h=DigikalaActivity.class.getDeclaredField("scanHandler");h.setAccessible(true);
                ((android.os.Handler)h.get(a)).removeCallbacksAndMessages(null);
                RetailerSession.confirmJetDelivery("ارسال به ونک","35.75|51.4");
                setField(a,"locationOnly",false);setField(a,"locationCompleted",true);setField(a,"scanning",true);
                setField(a,"scanLocation","ارسال به ونک");setField(a,"scanMode","on_demand");setField(a,"scanCoordinates","35.75|51.4");
                setField(a,"autoResults",new org.json.JSONArray().put(new JSONObject().put("id","milk").put("products",new org.json.JSONArray().put(new JSONObject().put("title","شیر یک لیتر")))));
                // A completed catalogue search must return directly, without opening the account basket.
                java.lang.reflect.Method arm=DigikalaActivity.class.getDeclaredMethod("finishAuto");arm.setAccessible(true);arm.invoke(a);
            }catch(Exception e){throw new AssertionError(e);}});
            for(int n=0;n<280&&scenario.getState()!=Lifecycle.State.DESTROYED;n++)Thread.sleep(100);
            assertEquals("Search returns without an account-basket callback",Lifecycle.State.DESTROYED,scenario.getState());
            assertEquals(Activity.RESULT_OK,scenario.getResult().getResultCode());
            assertTrue(scenario.getResult().getResultData().getBooleanExtra("auto_pending",false));
            String pending=SearchResult.peekPending(context);assertNotNull(pending);assertEquals(pending,SearchResult.peekPending(context));
            SearchResult.acknowledgePending(context,"different");assertTrue(SearchResult.hasPending(context));
            JSONObject result=new JSONObject(pending);SearchResult.acknowledgePending(context,pending);assertFalse(SearchResult.hasPending(context));
            assertFalse(result.has("error"));assertEquals("35.75|51.4",result.getString("coordinates"));
            assertEquals("milk",result.getJSONArray("items").getJSONObject(0).getString("id"));
            assertEquals(1,result.getJSONArray("items").getJSONObject(0).getJSONArray("products").length());
            assertFalse(result.has("account_status"));assertFalse(result.has("account_notice"));
            assertEquals(0,result.getJSONArray("checkout_quotes").length());
        }finally{InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);new DeliveryChoice(context).clear();}
    }
    @Test public void taskTypingUsesFourHundredWordsPerMinuteAndDoesNotRestartUnchangedMessages()throws Exception{
        String value="در حال بررسی کالا";
        long interval=ProgressTyping.characterInterval(value);
        int length=value.codePointCount(0,value.length());
        assertTrue(Math.abs(interval*length-600)<=value.length());
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())){
            scenario.onActivity(a->{
                final class FakeTimeline implements ProgressTyping.Timeline {
                    long time=1000,due=-1;
                    Runnable pending;
                    int cancellations;
                    public long now(){return time;}
                    public void cancel(){pending=null;due=-1;cancellations++;}
                    public void postAtTime(Runnable task,long when){pending=task;due=when;}
                    void advance(long elapsed){time+=elapsed;assertNotNull(pending);assertTrue(time>=due);Runnable task=pending;pending=null;due=-1;task.run();}
                }
                FakeTimeline timeline=new FakeTimeline();
                android.widget.TextView view=new android.widget.TextView(a);
                ProgressTyping typing=new ProgressTyping(view,timeline);
                typing.show(value,true);
                assertEquals("د",view.getText().toString());
                assertEquals(1000+interval,timeline.due);
                timeline.advance(300);
                String before=view.getText().toString();
                int expected=Math.min(length,1+(int)(300/interval));
                assertEquals(value.substring(0,value.offsetByCodePoints(0,expected)),before);
                assertTrue(before.length()>1&&before.length()<value.length());
                long due=timeline.due;int cancellations=timeline.cancellations;
                Runnable pending=timeline.pending;
                typing.show(value,false);
                assertEquals(before,view.getText().toString());
                assertEquals(due,timeline.due);
                assertSame(pending,timeline.pending);
                assertEquals(cancellations,timeline.cancellations);
                timeline.advance((length-1)*interval-300);
                assertEquals(value,view.getText().toString());
                assertNull(timeline.pending);
                typing.stop();
            });
        }
    }
    @Test public void slowInitialRenderDoesNotConsumeAnimationFrames()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())){
            scenario.onActivity(a->{
                final class Timeline implements ProgressTyping.Timeline {
                    long time=1000,due=-1;Runnable task;
                    public long now(){return time;}
                    public void cancel(){task=null;due=-1;}
                    public void postAtTime(Runnable r,long when){task=r;due=when;}
                }
                Timeline clock=new Timeline();android.widget.TextView view=new android.widget.TextView(a);
                view.addTextChangedListener(new android.text.TextWatcher(){
                    public void beforeTextChanged(CharSequence s,int start,int count,int after){}
                    public void onTextChanged(CharSequence s,int start,int before,int count){clock.time+=250;}
                    public void afterTextChanged(android.text.Editable s){}
                });
                String value="در حال بررسی کالا";
                ProgressTyping typing=new ProgressTyping(view,clock);
                typing.show(value,true);
                assertEquals("د",view.getText().toString());
                assertEquals(1250+ProgressTyping.characterInterval(value),clock.due);
                assertNotNull(clock.task);
                typing.stop();assertNull(clock.task);
            });
        }
    }
    @Test public void taskTypingCompletesOnRealMainLooper()throws Exception{
        String value="در حال بررسی کالا";
        java.util.concurrent.CountDownLatch completed=new java.util.concurrent.CountDownLatch(1);
        AtomicReference<ProgressTyping> typing=new AtomicReference<>();
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())){
            scenario.onActivity(a->{
                android.widget.TextView view=new android.widget.TextView(a);
                view.addTextChangedListener(new android.text.TextWatcher(){
                    public void beforeTextChanged(CharSequence s,int start,int count,int after){}
                    public void onTextChanged(CharSequence s,int start,int before,int count){if(value.contentEquals(s))completed.countDown();}
                    public void afterTextChanged(android.text.Editable s){}
                });
                typing.set(new ProgressTyping(view));
                typing.get().show(value,true);
                assertEquals("د",view.getText().toString());
            });
            assertTrue("Real main-looper animation must finish",completed.await(5,java.util.concurrent.TimeUnit.SECONDS));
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
