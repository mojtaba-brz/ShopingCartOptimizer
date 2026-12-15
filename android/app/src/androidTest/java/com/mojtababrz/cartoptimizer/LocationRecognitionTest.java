package com.mojtababrz.cartoptimizer;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Real WebView handoff for addresses already registered in Jet, with no header,
 * click marker or latitude-bearing catalog request to lean on. */
@RunWith(AndroidJUnit4.class)
public class LocationRecognitionTest {
    @Before public void clean(){InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{RetailerSession.discard();android.webkit.WebStorage.getInstance().deleteAllData();});new DeliveryChoice(ApplicationProvider.getApplicationContext()).clear();}
    @After public void release(){InstrumentationRegistry.getInstrumentation().runOnMainSync(RetailerSession::discard);}
    private Intent prepare(){return new Intent(ApplicationProvider.getApplicationContext(),DigikalaActivity.class).putExtra("prepare_location",true);}
    private void fixture(ActivityScenario<DigikalaActivity> s,String path,String html)throws Exception{
        AtomicReference<String> token=new AtomicReference<>();s.onActivity(a->token.set(RetailerFixtures.load(RetailerFixtures.browser(a),"https://www.digikalajet.com/"+path,html)));
        for(int i=0;i<100;i++){if(s.getState()==Lifecycle.State.DESTROYED)return;String r=eval(s,"document.querySelector('meta[name=cartwise-fixture]')?.content==="+JSONObject.quote(token.get()));if("true".equals(r))return;Thread.sleep(100);}fail("Fixture not loaded");
    }
    private String eval(ActivityScenario<DigikalaActivity> s,String js)throws Exception{
        AtomicReference<String> out=new AtomicReference<>();CountDownLatch done=new CountDownLatch(1);
        s.onActivity(a->RetailerFixtures.browser(a).evaluateJavascript(js,r->{out.set(r);done.countDown();}));assertTrue(done.await(5,TimeUnit.SECONDS));return out.get();
    }
    private JSONObject result(ActivityScenario<DigikalaActivity> s)throws Exception{
        for(int i=0;i<200&&s.getState()!=Lifecycle.State.DESTROYED;i++)Thread.sleep(100);
        assertEquals("A registered address must return automatically",Lifecycle.State.DESTROYED,s.getState());assertEquals(Activity.RESULT_OK,s.getResult().getResultCode());
        return new JSONObject(s.getResult().getResultData().getStringExtra("live_data"));
    }
    @Test public void guestRegistrationWithoutHeaderOrButtonEventWaitsForMapThenReturns()throws Exception{
        try(ActivityScenario<DigikalaActivity> s=ActivityScenario.launchActivityForResult(prepare())){
            fixture(s,"user/add-address","<div id='root'></div><div id='modal-root'><p>انتخاب از روی نقشه</p></div><script>const save=p=>localStorage.setItem('persist:DKNow',JSON.stringify({user:'NEVER_COPY_ACCOUNT',address:JSON.stringify({isLocationMode:true,isUsingDefaultLocation:false,defaultAddress:p})}));save({addressName:'پیش فرض',addressLatitude:35.780833,addressLongitude:51.464139});setTimeout(()=>save({addressAddress:'تهران، میدان ونک',addressLatitude:35.75,addressLongitude:51.4}),700);setTimeout(()=>document.getElementById('modal-root').style.cssText='position:fixed;top:100vh;width:0;height:0;overflow:hidden',2400);</script>");
            Thread.sleep(1200);assertEquals("Do not accept a choice while the map is still open",Lifecycle.State.RESUMED,s.getState());
            JSONObject data=result(s);assertEquals("ارسال به تهران، میدان ونک",data.getString("location"));assertTrue(data.getBoolean("location_only"));
            assertEquals("35.75|51.4",new DeliveryChoice(ApplicationProvider.getApplicationContext()).coordinates());assertFalse(data.toString().contains("NEVER_COPY_ACCOUNT"));
        }
    }
    @Test public void startupOpensPickerDirectlyOnlyWhenAddressIsMissing()throws Exception{
        android.content.Context context=ApplicationProvider.getApplicationContext();
        DeliveryChoice choice=new DeliveryChoice(context);
        choice.clear();
        Intent picker=MainActivity.initialAddressIntent(context);
        assertNotNull(picker);
        assertTrue(picker.getBooleanExtra("app_picker",false));
        assertFalse(picker.getBooleanExtra("prepare_location",false));
        try(ActivityScenario<DigikalaActivity> scenario=ActivityScenario.launchActivityForResult(picker)){
            scenario.onActivity(a->{try{
                java.lang.reflect.Field field=DigikalaActivity.class.getDeclaredField("addressPicker");field.setAccessible(true);
                JetAddressPicker visible=(JetAddressPicker)field.get(a);
                assertTrue("The picker must already be visible when the activity resumes",visible!=null&&visible.isShowing());
            }catch(Exception e){throw new AssertionError(e);}});
            String[] declared=context.getPackageManager().getPackageInfo(context.getPackageName(),android.content.pm.PackageManager.GET_PERMISSIONS).requestedPermissions;
            assertNotNull(declared);
            assertFalse("No physical GPS permission",java.util.Arrays.asList(declared).contains("android.permission.ACCESS_FINE_LOCATION"));
            assertFalse("No approximate location permission",java.util.Arrays.asList(declared).contains("android.permission.ACCESS_COARSE_LOCATION"));
            assertFalse("No legacy GPS approval stored",context.getSharedPreferences("digikala-delivery",android.content.Context.MODE_PRIVATE).contains("gps-approved"));
        }
        choice.rememberJet("ارسال به ونک","35.75|51.4");
        assertNull("A valid local address must skip the startup location activity",MainActivity.initialAddressIntent(context));
        choice.rememberJet("ارسال به ونک","");
        assertNotNull("A label alone is not a configured delivery point",MainActivity.initialAddressIntent(context));
    }
    @Test public void cachedAccountChoiceWithoutHeaderOrNetworkOverridesOldAppBookmark()throws Exception{
        Intent manual=new Intent(ApplicationProvider.getApplicationContext(),DigikalaActivity.class).putExtra("query","fixture");
        try(ActivityScenario<DigikalaActivity> seed=ActivityScenario.launch(manual)){
            fixture(seed,"search/v2/result?q=fixture","<div id='root'><p>موقعیت در جت ثبت شد</p></div><script>localStorage.setItem('persist:DKNow',JSON.stringify({user:'KEEP_ACCOUNT',address:JSON.stringify({isLocationMode:false,isUsingDefaultLocation:false,defaultAddress:{addressId:123,addressName:'خانه',addressAddress:'خیابان آزادی',addressLatitude:'35.75001',addressLongitude:'51.41001'}})}));</script>");
        }
        new DeliveryChoice(ApplicationProvider.getApplicationContext()).rememberJet("ارسال به نشانی قدیمی","36|52");
        try(ActivityScenario<DigikalaActivity> s=ActivityScenario.launchActivityForResult(prepare())){
            JSONObject data=result(s);assertEquals("ارسال به خیابان آزادی",data.getString("location"));
            assertEquals("35.75001|51.41001",new DeliveryChoice(ApplicationProvider.getApplicationContext()).coordinates());assertFalse(data.toString().contains("KEEP_ACCOUNT"));assertFalse(data.toString().contains("addressId"));
        }
    }
    @Test public void savedPointIsNotDowngradedByEarlyMatchingHeader()throws Exception{
        DeliveryChoice choice=new DeliveryChoice(ApplicationProvider.getApplicationContext());
        choice.rememberJet("ارسال به ونک","35.7|51.4");
        try(ActivityScenario<DigikalaActivity> s=ActivityScenario.launchActivityForResult(prepare())){
            // Simulate an early label while the retailer initializes its address
            // preference. Clear once only, so a restoration reload can succeed.
            fixture(s,"search/v2/result?q=fixture","<div id='root'><p>ارسال به ونک</p></div><script>if(!sessionStorage.getItem('fixture-early-header')){sessionStorage.setItem('fixture-early-header','1');localStorage.removeItem('persist:DKNow');setTimeout(()=>{if(!localStorage.getItem('persist:DKNow'))localStorage.setItem('persist:DKNow',JSON.stringify({address:JSON.stringify({isLocationMode:true,isUsingDefaultLocation:false,defaultAddress:{addressAddress:'ونک',addressLatitude:35.7,addressLongitude:51.4}})}))},1800)}</script>");
            JSONObject data=result(s);
            assertEquals("ارسال به ونک",data.getString("location"));
            assertEquals("35.7|51.4",choice.coordinates());
            assertEquals("35.7|51.4",RetailerSession.deliveryCoordinates());
        }
    }
    @Test public void invalidNewServiceAddressCannotBeHiddenByAnOldConfirmedLabel()throws Exception{
        Intent manual=new Intent(ApplicationProvider.getApplicationContext(),DigikalaActivity.class).putExtra("query","fixture");
        try(ActivityScenario<DigikalaActivity> seed=ActivityScenario.launch(manual)){
            fixture(seed,"search/v2/result?q=fixture","<div id='root'><p>نشانی نیاز به اصلاح دارد</p></div><script>localStorage.setItem('persist:DKNow',JSON.stringify({address:JSON.stringify({isLocationMode:false,defaultAddress:{addressId:123,addressAddress:'نشانی جدید',addressLatitude:35.76,addressLongitude:51.41,addressIsCoordinatesValid:false}})}));</script>");
        }
        new DeliveryChoice(ApplicationProvider.getApplicationContext()).rememberJet("ارسال به نشانی قدیمی","35.75|51.4");
        RetailerSession.confirmJetDelivery("ارسال به نشانی قدیمی","35.75|51.4");
        try(ActivityScenario<DigikalaActivity> s=ActivityScenario.launchActivityForResult(prepare())){
            Thread.sleep(2000);assertEquals("A stale in-memory label must not stand in for an invalid new address",Lifecycle.State.RESUMED,s.getState());
            assertTrue(eval(s,"localStorage.getItem('persist:DKNow')").contains("addressIsCoordinatesValid"));
            s.onActivity(a->{try{java.lang.reflect.Field f=DigikalaActivity.class.getDeclaredField("read");f.setAccessible(true);((android.widget.Button)f.get(a)).performClick();}catch(Exception e){throw new AssertionError(e);}});
            Thread.sleep(700);assertEquals("Manual verification must also reject the invalid address",Lifecycle.State.RESUMED,s.getState());
        }
    }

}
