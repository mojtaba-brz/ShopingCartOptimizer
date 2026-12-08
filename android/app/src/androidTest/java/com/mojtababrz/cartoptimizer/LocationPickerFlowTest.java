package com.mojtababrz.cartoptimizer;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.view.View;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class LocationPickerFlowTest {
    private final AtomicReference<String> hydrated=new AtomicReference<>("");
    @Before public void clean(){InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{RetailerSession.discard();android.webkit.WebStorage.getInstance().deleteAllData();});new DeliveryChoice(ApplicationProvider.getApplicationContext()).clear();}
    @After public void release(){InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);}
    private ActivityScenario<DigikalaActivity> launch()throws Exception{
        ActivityScenario<DigikalaActivity> s=ActivityScenario.launchActivityForResult(new Intent(ApplicationProvider.getApplicationContext(),DigikalaActivity.class).putExtra("query","fixture"));
        CountDownLatch loaded=new CountDownLatch(1);s.onActivity(a->{WebView web=RetailerFixtures.browser(a);WebViewClient original=web.getWebViewClient();RetailerSession.cancelPendingNavigation(web);web.stopLoading();web.getSettings().setCacheMode(android.webkit.WebSettings.LOAD_NO_CACHE);web.setWebViewClient(new WebViewClient(){
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                String html="<!doctype html><meta charset='utf-8'><div id='root'></div><script>const raw=localStorage.getItem('persist:DKNow');const p=raw?JSON.parse(JSON.parse(raw).address).defaultAddress:{};window.fixtureHydratedAddress=p.addressAddress||'';document.getElementById('root').textContent=window.fixtureHydratedAddress;</script>";
                return RetailerFixtures.htmlResponse(html.getBytes(StandardCharsets.UTF_8));
            }
            public void onPageFinished(WebView v,String url){if(!url.equals(v.getUrl()))return;v.evaluateJavascript("window.fixtureHydratedAddress||''",r->{if(r!=null&&!r.equals("\"\"")&&!r.equals("null"))hydrated.set(r);loaded.countDown();original.onPageFinished(v,url);});}
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return original.shouldOverrideUrlLoading(v,r);}
            @Override public void onReceivedError(WebView v,WebResourceRequest r,android.webkit.WebResourceError error){RetailerFixtures.reportError(r,error);original.onReceivedError(v,r,error);}
        });web.loadUrl("https://www.digikalajet.com/");});assertTrue(loaded.await(10,TimeUnit.SECONDS));return s;
    }
    private AlertDialog dialog(DigikalaActivity a){try{java.lang.reflect.Field p=DigikalaActivity.class.getDeclaredField("addressPicker");p.setAccessible(true);java.lang.reflect.Field d=JetAddressPicker.class.getDeclaredField("dialog");d.setAccessible(true);return (AlertDialog)d.get(p.get(a));}catch(Exception e){throw new AssertionError(e);}}
    private String response(boolean covered){return "{\"status\":200,\"data\":{\"is_in_service_range\":"+covered+",\"approximate_address\":\"میدان ونک\",\"city_name\":\"تهران\"}}";}
    private String rows(String label){return "{\"status\":200,\"data\":[{\"title\":\""+label+"\",\"address\":\"تهران، "+label+"\",\"latitude\":35.75,\"longitude\":51.4}]}";}
    private void search(ActivityScenario<DigikalaActivity> s,String query){s.onActivity(a->{AlertDialog d=dialog(a);((EditText)d.findViewById(R.id.address_query)).setText(query);d.findViewById(R.id.address_search).performClick();});}
    private void waitForRows(ActivityScenario<DigikalaActivity> s,String expected)throws Exception{
        for(int i=0;i<100;i++){AtomicReference<String> text=new AtomicReference<>("");s.onActivity(a->{LinearLayout list=dialog(a).findViewById(R.id.address_results);if(list.getChildCount()>0)text.set(((TextView)list.getChildAt(0)).getText().toString());});if(text.get().contains(expected))return;Thread.sleep(50);}fail("Address results did not arrive");
    }
    private void confirm(ActivityScenario<DigikalaActivity> s){s.onActivity(a->{AlertDialog d=dialog(a);((LinearLayout)d.findViewById(R.id.address_results)).getChildAt(0).performClick();d.findViewById(R.id.address_confirm).performClick();});}
    @Test public void selectionConfirmsWithoutMapOrGpsAndHydratesJetBeforeReading()throws Exception{
        try(ActivityScenario<DigikalaActivity> s=launch()){
            s.onActivity(a->a.openAddressPicker(new JetAddressClient(path->path.startsWith("/map/search/")?rows("میدان ونک"):response(true))));search(s,"ونک");waitForRows(s,"ونک");
            if(android.os.Build.VERSION.SDK_INT<36){
                s.onActivity(a->((LinearLayout)dialog(a).findViewById(R.id.address_results)).getChildAt(0).performClick());Thread.sleep(250);
                android.graphics.Bitmap bitmap=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();assertNotNull(bitmap);
                java.io.File folder=new java.io.File(ApplicationProvider.getApplicationContext().getFilesDir(),"qa");folder.mkdirs();try(java.io.FileOutputStream out=new java.io.FileOutputStream(new java.io.File(folder,"location-picker.png"))){bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,out);}bitmap.recycle();
            }
            confirm(s);
            for(int i=0;i<150&&s.getState()!=Lifecycle.State.DESTROYED;i++)Thread.sleep(100);
            assertEquals(Lifecycle.State.DESTROYED,s.getState());assertEquals(Activity.RESULT_OK,s.getResult().getResultCode());
            JSONObject data=new JSONObject(s.getResult().getResultData().getStringExtra("live_data"));assertEquals("ارسال به تهران، میدان ونک",data.getString("location"));assertEquals("35.75|51.4",new DeliveryChoice(ApplicationProvider.getApplicationContext()).coordinates());assertTrue("Retailer document must hydrate the selected address: "+hydrated.get(),hydrated.get().contains("میدان ونک"));
            android.content.Context context=ApplicationProvider.getApplicationContext();
            String[] declared;
            try {declared=context.getPackageManager().getPackageInfo(context.getPackageName(),android.content.pm.PackageManager.GET_PERMISSIONS).requestedPermissions;}
            catch(android.content.pm.PackageManager.NameNotFoundException e){throw new AssertionError(e);}
            assertFalse("Physical GPS permission must not be declared",java.util.Arrays.asList(declared).contains("android.permission.ACCESS_FINE_LOCATION"));
            assertFalse("Approximate location permission must not be declared",java.util.Arrays.asList(declared).contains("android.permission.ACCESS_COARSE_LOCATION"));
        }
    }
    @Test public void lateSearchCannotReplaceNewResultsAndOutsideRangeDoesNotSave()throws Exception{
        CountDownLatch oldStarted=new CountDownLatch(1),releaseOld=new CountDownLatch(1);
        try(ActivityScenario<DigikalaActivity> s=launch()){
            s.onActivity(a->a.openAddressPicker(new JetAddressClient(path->{if(path.contains(android.net.Uri.encode("قدیمی"))){oldStarted.countDown();releaseOld.await(5,TimeUnit.SECONDS);return rows("قدیمی");}return path.startsWith("/map/search/")?rows("ونک"):response(false);})));search(s,"قدیمی");assertTrue(oldStarted.await(5,TimeUnit.SECONDS));search(s,"ونک");waitForRows(s,"ونک");releaseOld.countDown();Thread.sleep(150);waitForRows(s,"ونک");confirm(s);
            for(int i=0;i<100;i++){AtomicReference<String> message=new AtomicReference<>();s.onActivity(a->message.set(((TextView)dialog(a).findViewById(R.id.address_message)).getText().toString()));if(message.get().equals(AppLanguage.text(ApplicationProvider.getApplicationContext(),"سوپرمارکت دیجی‌کالا این نقطه را خارج از محدودهٔ خدمات اعلام کرده است؛ نشانی دیگری انتخاب کنید.")))break;if(i==99)fail("Range error not shown: "+message.get());Thread.sleep(50);}
            assertEquals(Lifecycle.State.RESUMED,s.getState());assertEquals("",new DeliveryChoice(ApplicationProvider.getApplicationContext()).location());
        }finally{releaseOld.countDown();}
    }
    @Test public void cancellingPendingVerificationCannotCommitLateAddress()throws Exception{
        CountDownLatch requested=new CountDownLatch(1),release=new CountDownLatch(1);
        try(ActivityScenario<DigikalaActivity> s=launch()){
            s.onActivity(a->a.openAddressPicker(new JetAddressClient(path->{if(path.startsWith("/map/search/"))return rows("ونک");requested.countDown();release.await(5,TimeUnit.SECONDS);return response(true);})));search(s,"ونک");waitForRows(s,"ونک");confirm(s);assertTrue(requested.await(5,TimeUnit.SECONDS));
            s.onActivity(a->dialog(a).getButton(AlertDialog.BUTTON_NEGATIVE).performClick());release.countDown();Thread.sleep(250);assertEquals(Activity.RESULT_CANCELED,s.getResult().getResultCode());assertEquals("",new DeliveryChoice(ApplicationProvider.getApplicationContext()).location());
        }finally{release.countDown();}
    }
    @Test public void appOwnedMapClosesBackToAddressSearch()throws Exception{
        try(ActivityScenario<DigikalaActivity> s=launch()){
            AtomicReference<WebView> browser=new AtomicReference<>();
            AtomicReference<android.app.Dialog> window=new AtomicReference<>();
            s.onActivity(a->{try{
                a.openAddressPicker(new JetAddressClient(path->rows("ونک")));
                dialog(a).findViewById(R.id.address_map).performClick();
                java.lang.reflect.Field field=DigikalaActivity.class.getDeclaredField("addressPicker");field.setAccessible(true);Object picker=field.get(a);
                field=JetAddressPicker.class.getDeclaredField("mapDialog");field.setAccessible(true);Object map=field.get(picker);
                field=DeliveryMap.class.getDeclaredField("web");field.setAccessible(true);browser.set((WebView)field.get(map));
                field=DeliveryMap.class.getDeclaredField("dialog");field.setAccessible(true);window.set((android.app.Dialog)field.get(map));
                assertTrue(browser.get().getSettings().getJavaScriptEnabled());assertFalse(browser.get().getSettings().getAllowFileAccess());
            }catch(Exception e){throw new AssertionError(e);}});
            boolean ready=false;
            for(int i=0;i<100&&!ready;i++){
                CountDownLatch done=new CountDownLatch(1);AtomicReference<String> result=new AtomicReference<>();
                s.onActivity(a->browser.get().evaluateJavascript("Boolean(document.querySelector('.map-marker') && document.querySelectorAll('.map-controls button').length===2 && document.querySelector('.map-tile') && document.querySelector('#map').clientHeight>=180 && document.querySelector('#choose').getBoundingClientRect().bottom<=innerHeight+1)",raw->{result.set(raw);done.countDown();}));
                assertTrue(done.await(5,TimeUnit.SECONDS));ready="true".equals(result.get());if(!ready)Thread.sleep(100);
            }
            assertTrue("The actual bundled map and controls must render within the native viewport, even if tiles are offline",ready);
            s.onActivity(a->{
                WebView web=browser.get();assertTrue("Map viewport must have substantial height",web.getHeight()/a.getResources().getDisplayMetrics().density>=180);
                android.graphics.Rect visible=new android.graphics.Rect();assertTrue(web.getGlobalVisibleRect(visible));assertTrue(visible.height()>=web.getHeight()*0.9);
                window.get().findViewById(R.id.address_close_map).performClick();
                assertTrue(dialog(a).isShowing());assertTrue(dialog(a).findViewById(R.id.address_query).isEnabled());
            });
            assertEquals("",new DeliveryChoice(ApplicationProvider.getApplicationContext()).location());
        }
    }

}
