package com.mojtababrz.cartoptimizer;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.view.ViewGroup;
import org.json.JSONObject;
import org.json.JSONArray;
import android.os.Handler;
import android.os.Looper;
import org.json.JSONTokener;
import java.nio.charset.StandardCharsets;

/** Official site, its location/map picker and live price reading. No JS interfaces. */
public final class DigikalaActivity extends Activity {
    private WebView shop;
    // Main-thread-only handoff. The retailer Activity still owns its WebViews and
    // foreground-service lifecycle; the planner owns the visible progress UI.
    private static DigikalaActivity inlineWorker;
    private FrameLayout inlineContent;
    private LinearLayout inlineContentHome;
    private int inlineContentIndex;
    private android.view.ViewGroup.LayoutParams inlineContentParams;
    private boolean inlineSearch,inlineHandedOff,inlineEditRequested,inlineMetrics;
    private int inlineProducts,inlineStores,inlineWorkers;
    private String inlineDetail="";
    private JSONArray inlineTasks=new JSONArray();
    static boolean inlineSearchActive(){return inlineWorker!=null&&!inlineWorker.resultReturned;}
    static JSONObject inlineSearchStatus(){
        DigikalaActivity worker=inlineWorker;if(worker==null||worker.resultReturned)return null;
        try{
            JSONObject status=new JSONObject().put("running",true).put("completed",worker.autoIndex)
                .put("total",worker.autoItems.length()).put("detail",worker.inlineDetail)
                .put("tasks",worker.inlineTasks).put("needs_address",!worker.scanning&&worker.addressFallback!=null&&worker.addressFallback.getVisibility()==android.view.View.VISIBLE);
            if(worker.inlineMetrics)status.put("products",worker.inlineProducts).put("stores",worker.inlineStores).put("active_workers",worker.inlineWorkers);
            return status;
        }catch(org.json.JSONException e){return null;}
    }
    static void cancelInlineSearch(){DigikalaActivity worker=inlineWorker;if(worker!=null&&!worker.resultReturned)worker.cancelSearch();}
    static boolean editInlineAddress(Activity caller){
        DigikalaActivity worker=inlineWorker;
        if(worker==null||worker.scanning||worker.resultReturned||worker.isFinishing()||worker.isDestroyed()||worker.addressFallback==null||worker.addressFallback.getVisibility()!=android.view.View.VISIBLE)return false;
        worker.inlineEditRequested=true;worker.inlineHandedOff=false;worker.restoreInlineContent();
        caller.startActivity(new Intent(caller,DigikalaActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT|Intent.FLAG_ACTIVITY_SINGLE_TOP));
        return true;
    }
    // The search pages must have a real, visible window and normal viewport.
    // Moving the existing frame (not recreating WebViews) preserves cookies,
    // scripts, worker ownership and the same parent used by JetSearchPool.
    static void attachInlineContent(FrameLayout host){
        DigikalaActivity worker=inlineWorker;
        if(worker==null||worker.resultReturned||!worker.inlineHandedOff||worker.inlineContent==null||host==null)return;
        FrameLayout content=worker.inlineContent;
        if(content.getParent()==host)return;
        if(content.getParent() instanceof ViewGroup)((ViewGroup)content.getParent()).removeView(content);
        content.clearFocus();
        content.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
        content.setImportantForAccessibility(android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        // Keep the frame VISIBLE: hiding it or using a stopped Activity window
        // throttles JavaScript and can prevent lazy-loaded catalogue cards.
        host.addView(content,0,new FrameLayout.LayoutParams(-1,-1));
        if(worker.shop!=null)worker.shop.onResume();
    }
    static void detachInlineContent(FrameLayout host){
        DigikalaActivity worker=inlineWorker;
        if(worker!=null&&worker.inlineContent!=null&&worker.inlineContent.getParent()==host)worker.restoreInlineContent();
    }
    private void restoreInlineContent(){
        if(inlineContent==null||inlineContent.getParent()==inlineContentHome)return;
        if(inlineContent.getParent() instanceof ViewGroup)((ViewGroup)inlineContent.getParent()).removeView(inlineContent);
        inlineContent.setDescendantFocusability(ViewGroup.FOCUS_AFTER_DESCENDANTS);
        inlineContent.setImportantForAccessibility(android.view.View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        if(inlineContentHome!=null&&!isDestroyed()&&!isFinishing())
            inlineContentHome.addView(inlineContent,Math.min(inlineContentIndex,inlineContentHome.getChildCount()),inlineContentParams);
    }
    private void releaseInlineSearch(){
        if(inlineWorker==this){restoreInlineContent();inlineWorker=null;}
    }
    private void handoffInlineSearch(){
        if(!inlineSearch||inlineHandedOff||!activityResumed||resultReturned||isFinishing()||isDestroyed())return;
        inlineHandedOff=true;clearTaskTyping();
        // Reorder, never CLEAR_TOP: the existing retailer Activity must remain alive.
        startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT|Intent.FLAG_ACTIVITY_SINGLE_TOP));
        overridePendingTransition(0,0);
    }
    private JetSearchPool searchPool;
    private JSONObject searchResources;
    private TextView status;
    private Button read;
    private String captureScript, checkoutScript, locationScript, jetScript, preferenceScript,deliveryPointScript,expansionScript;
    private boolean appPicker;private boolean preparing,restoreReloaded,manualLocationChange,locationRestoreTried,locationCompleted,sawLocationEditor;
    private int locationEpoch;
    private String locationBaseline="",lastLocationPoint="",stableLocationKey="";
    private long stableLocationSince;
    private androidx.webkit.ScriptHandler locationHandler;
    private final java.util.HashSet<String> expandedStores=new java.util.HashSet<>();
    private String activeStore="",activeShopId="";
    private boolean returningToGlobal;
    private long queryStarted;
    private int globalScrolls,completedStores;
    private final java.util.HashSet<String> seenStores=new java.util.HashSet<>();
    private ProgressBar scrollSpinner;
    private static final String HOME="https://www.digikalajet.com/";
    private static String searchURL(String query){return HOME+"search/v2/result?q="+Uri.encode(query);}
    private boolean automated(){return autoItems!=null||preparing||appPicker||accountQuote;}
    private LinearLayout progressLayer;
    private TextView progressDetail,progressCount;
    private ProgressBar progressBar;
    private android.widget.ScrollView taskScroll;
    private LinearLayout taskRows;
    private final java.util.LinkedHashMap<String,ProgressTyping> taskTyping=new java.util.LinkedHashMap<>();
    private Button addressFallback;

    private boolean cartOnly, cartReadStarted,accountOnly,accountQuote;
    private String accountScript,accountNotice="";private boolean accountReadPending,resultReturned,activityResumed;private long cartDeadline;
    private static final long CART_TIMEOUT_MS=20000;
    private static final String CART_UNVERIFIED="خواندن سبد حساب کامل نشد؛ مبلغ تأیید نشده است.";
    private final Runnable cartTimeout=this::onCartTimeout;
    private String checkoutUrl="";
    private final JSONArray checkoutQuotes=new JSONArray();
    private String itemId;
    private boolean locationOnly, captureNotice;
    private GeolocationPermissions.Callback locationCallback;
    private String locationOrigin;
    private DeliveryChoice deliveryChoice;
    private JetAddressPicker addressPicker;
    private JSONObject addressToApply;
    private boolean applyingPickedAddress,officialLocationEditor;
    private Button closeMap;
    private AlertDialog geolocationDialog;
    private JSONArray autoItems, autoResults;
    private int autoIndex, stableCount;
    private String lastFingerprint="", priorFingerprint="", autoQuery="", scanLocation="", scanMode="",scanCoordinates="";
    private long scanStarted;
    private boolean scanning, sameQuery;
    private JSONArray collectedProducts;
    private java.util.HashSet<String> collectedKeys;
    private int quietScrolls, scrollSteps;
    private final Handler scanHandler=new Handler(Looper.getMainLooper());
    private static final int LOCATION_REQUEST = 31;

    static boolean retailer(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && uri.getUserInfo() == null
            && (uri.getPort() == -1 || uri.getPort() == 443)
            && ("www.digikalajet.com".equals(uri.getHost()) || "digikalajet.com".equals(uri.getHost()));
    }
    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);AppAppearance.apply(this);
        AppLanguage.apply(this);
        if(android.os.Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::handleBack);
        deliveryChoice=new DeliveryChoice(this);
        accountOnly=getIntent().getBooleanExtra("account_login",false);accountQuote=getIntent().getBooleanExtra("account_quote",false);
        appPicker=getIntent().getBooleanExtra("app_picker",false);
        cartOnly=accountQuote||getIntent().getBooleanExtra("checkout_only",false);preparing=getIntent().getBooleanExtra("prepare_location",false);
        if(accountQuote&&!DeliveryChoice.usableLabel(deliveryChoice.location())){scanLocation=deliveryChoice.location();scanMode=deliveryChoice.mode();returnAccountCart(null,"ابتدا موقعیت تحویل را انتخاب کنید.");return;}
        itemId = getIntent().getStringExtra("item_id");
        String automatic=getIntent().getStringExtra("automatic_items");
        if(automatic!=null) {
            try {
                autoItems=new JSONArray(automatic);
                if(autoItems.length()<1 || autoItems.length()>15) throw new IllegalArgumentException();
                for(int i=0;i<autoItems.length();i++) {
                    JSONObject item=autoItems.getJSONObject(i);String name=item.getString("name"), id=item.getString("id");
                    int qty=item.getInt("quantity");
                    if(name.trim().isEmpty()||name.length()>300||id.trim().isEmpty()||id.length()>100||qty<1||qty>50) throw new IllegalArgumentException();
                }
                autoResults=new JSONArray();
                inlineSearch=getIntent().getBooleanExtra("inline_search",false);
                if(inlineSearch)inlineWorker=this;
            } catch(Exception error) {setResult(RESULT_CANCELED);finish();return;}
        }
        locationOnly = !accountQuote&&(automated() || getIntent().getBooleanExtra("location_only", false));
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);root.setLayoutDirection(AppLanguage.direction(this));
        root.setBackgroundColor(AppAppearance.paper(this));
        root.setPadding(0, 0, 0, 0);
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        LinearLayout toolbar = new LinearLayout(this);toolbar.setOrientation(LinearLayout.VERTICAL);
        toolbar.setBackgroundColor(AppAppearance.surface(this));toolbar.setPadding(AppAppearance.dp(this,12),AppAppearance.dp(this,8),AppAppearance.dp(this,12),AppAppearance.dp(this,8));
        LinearLayout secondaryActions=new LinearLayout(this),mainActions=new LinearLayout(this);
        toolbar.addView(secondaryActions,new LinearLayout.LayoutParams(-1,-2));toolbar.addView(mainActions,new LinearLayout.LayoutParams(-1,-2));
        Button back = new Button(this); back.setText(AppLanguage.text(DigikalaActivity.this,automated()?"توقف جست‌وجو":"بازگشت")); back.setOnClickListener(v -> {if(automated())cancelSearch();else handleBack();});
        back.setId(R.id.retailer_back);AppAppearance.button(back,false);
        read = new Button(this); read.setText(autoItems!=null && locationOnly ? AppLanguage.text(DigikalaActivity.this,"ثبت موقعیت و شروع") : locationOnly ? AppLanguage.text(DigikalaActivity.this,"ثبت موقعیت") : AppLanguage.text(DigikalaActivity.this,"خواندن کالاها"));
        if(cartOnly)read.setText(AppLanguage.text(DigikalaActivity.this,"خواندن سبد"));
        if(accountOnly)read.setText(AppLanguage.text(this,"ورود انجام شد"));
        read.setId(R.id.retailer_read);AppAppearance.button(read,true);read.setOnClickListener(v -> {if(accountOnly)completeAccount();else capture();});addAction(mainActions,read);addAction(mainActions,back);
        Button home = new Button(this); home.setText(AppLanguage.text(DigikalaActivity.this,"تغییر موقعیت"));
        AppAppearance.button(home,false);home.setOnClickListener(v -> beginLocationChange());addAction(secondaryActions,home);
        closeMap=new Button(this);closeMap.setId(R.id.address_close_map);closeMap.setText(AppLanguage.text(DigikalaActivity.this,"بستن نقشه"));closeMap.setVisibility(android.view.View.GONE);closeMap.setOnClickListener(v->closeOfficialMap());AppAppearance.button(closeMap,false);addAction(secondaryActions,closeMap);
        if(automated()){home.setVisibility(android.view.View.GONE);if(!locationOnly||!deliveryChoice.location().isEmpty()||preparing)read.setVisibility(android.view.View.GONE);}
        if(accountOnly||accountQuote){home.setVisibility(android.view.View.GONE);back.setText(AppLanguage.text(this,"بازگشت به برنامه"));}
        status = new TextView(this);status.setId(R.id.retailer_status); status.setPadding(16,8,16,8);
        status.setText(RetailerSession.mode(deliveryChoice.mode()) ? AppLanguage.text(DigikalaActivity.this,"نشست سوپرمارکت دیجی‌کالا حفظ شده است؛ فقط برای تغییر آدرس، «تغییر موقعیت» را بزنید.") : AppLanguage.text(DigikalaActivity.this,"آدرس و روش ارسال را در سوپرمارکت دیجی‌کالا انتخاب کنید. جست‌وجوی آدرس و نقشه در دسترس است.")); root.addView(status);
        if(locationOnly && !automated()) RetailerSession.changingLocation();
        shop = RetailerSession.acquire(this);
        updateStatus();
        FrameLayout content=new FrameLayout(this);content.addView(shop,new FrameLayout.LayoutParams(-1,-1));
        root.addView(content,new LinearLayout.LayoutParams(-1,0,1));
        if(inlineSearch){inlineContent=content;inlineContentHome=root;inlineContentIndex=root.indexOfChild(content);inlineContentParams=content.getLayoutParams();}
        buildProgress(content);
        root.addView(toolbar,new LinearLayout.LayoutParams(-1,-2));
        if(automated())showProgress(AppLanguage.text(DigikalaActivity.this,"بررسی موقعیت سوپرمارکت دیجی‌کالا"),AppLanguage.text(DigikalaActivity.this,"پیش از جست‌وجو، موقعیت انتخاب‌شده بررسی و بازیابی می‌شود…"));
        WebSettings s = shop.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false); s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false); s.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(shop, false);
        shop.setWebViewClient(new WebViewClient() {
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                RetailerSession.observe(request);return null;
            }
            @Override public boolean onRenderProcessGone(WebView view,android.webkit.RenderProcessGoneDetail detail) {
                RetailerSession.rendererGone(view);
                if(view!=shop)return true;
                boolean keepBackgroundSearch=scanning&&SearchForegroundService.isActive();
                shop=null;if(!keepBackgroundSearch)scanning=false;++locationEpoch;
                scanHandler.removeCallbacksAndMessages(null);
                if(searchPool!=null)searchPool.stop();
                locationCallback=null;locationOrigin=null;finishGeolocation(false);
                read.setEnabled(false);
                if((isFinishing()||isDestroyed())&&!keepBackgroundSearch)return true;
                if(autoItems!=null){if(cartReadStarted){accountNotice=CART_UNVERIFIED;finishAuto();}else finishAutoError("مرورگر فروشگاه بسته شد؛ جست‌وجو را دوباره شروع کنید.");return true;}
                if(accountQuote){returnAccountCart(null,CART_UNVERIFIED);return true;}
                if(automated()) {setResult(RESULT_CANCELED);finish();return true;}
                status.setText(AppLanguage.text(DigikalaActivity.this,"مرورگر سوپرمارکت دیجی‌کالا بسته شد؛ به برنامه برگردید و دوباره تلاش کنید. لیست خرید شما ذخیره است."));return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                if (retailer(request.getUrl())) {RetailerSession.noticeNavigation(request.getUrl());return false;}
                status.setText(AppLanguage.text(DigikalaActivity.this,"این پیوند خارج از سوپرمارکت دیجی‌کالا است؛ برای خواندن قیمت‌ها به سوپرمارکت برگردید."));
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                if(view!=shop||autoSearchUnavailable()||!url.equals(view.getUrl()))return;
                CookieManager.getInstance().flush();
                if (!retailer(Uri.parse(url))) return;
                if(addressToApply!=null){if("/user/add-address".equals(Uri.parse(url).getPath()))writePickedAddress();return;}
                applyingPickedAddress=false;
                if(accountOnly)return;
                if(accountQuote){return;}
                updateStatus();
                if(locationOnly&&!scanning)restartLocationPolling();
            }
            @Override public void onReceivedError(WebView view, android.webkit.WebResourceRequest req, android.webkit.WebResourceError error) {
                if (view==shop&&!isFinishing()&&!isDestroyed()&&req.isForMainFrame()) status.setText(AppLanguage.text(DigikalaActivity.this,"اتصال به سوپرمارکت دیجی‌کالا برقرار نشد؛ اینترنت را بررسی و دوباره تلاش کنید."));
            }
        });
        shop.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!retailer(Uri.parse(origin))||automated()) { callback.invoke(origin,false,false); return; }
                if(deliveryChoice.locationApproved() && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin,true,true);return;
                }
                finishGeolocation(false);locationCallback=callback;locationOrigin=origin;
                geolocationDialog=new AlertDialog.Builder(DigikalaActivity.this).setMessage(AppLanguage.text(DigikalaActivity.this,"موقعیت گوشی با سوپرمارکت دیجی‌کالا به اشتراک گذاشته شود؟ این دسترسی اختیاری است؛ از «بستن نقشه» می‌توانید نشانی را بدون GPS انتخاب کنید."))
                    .setPositiveButton(AppLanguage.text(DigikalaActivity.this,"استفاده از موقعیت گوشی"), (d,w) -> {
                        if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {deliveryChoice.approveLocation();finishGeolocation(true);}
                        else requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION}, LOCATION_REQUEST);
                    }).setNegativeButton(AppLanguage.text(DigikalaActivity.this,"انتخاب بدون GPS"), (d,w) -> {finishGeolocation(false);closeOfficialMap();})
                    .setOnCancelListener(d -> finishGeolocation(false)).create();geolocationDialog.show();AppAppearance.dialogButtons(geolocationDialog);
            }
            @Override public void onGeolocationPermissionsHidePrompt(){locationCallback=null;locationOrigin=null;if(geolocationDialog!=null){geolocationDialog.dismiss();geolocationDialog=null;}}
        });
        try (java.io.InputStream input=getAssets().open("digikala-capture.js")) {
            captureScript=new String(readScript(input), StandardCharsets.UTF_8);
        } catch (Exception error) { status.setText(AppLanguage.text(DigikalaActivity.this,"خواندن کالاها در دسترس نیست؛ به لیست خرید برگردید.")); read.setEnabled(false); }
        try(java.io.InputStream input=getAssets().open("digikala-checkout.js")) {
            checkoutScript=new String(readScript(input),StandardCharsets.UTF_8);
            captureScript="(()=>{const data="+captureScript+";data.checkout="+checkoutScript+";return data;})()";
        }catch(Exception ignored){}
        try(java.io.InputStream in=getAssets().open("digikala-location.js")) {
            JSONObject saved=new JSONObject();saved.put("location",deliveryChoice.location());saved.put("shipment_type",deliveryChoice.mode());
            locationScript="("+new String(readScript(in),StandardCharsets.UTF_8)+")("+saved.toString()+")";
        }catch(Exception ignored){}
        try(java.io.InputStream in=getAssets().open("jet-dom.js")){jetScript=new String(readScript(in),StandardCharsets.UTF_8);}catch(Exception ignored){}
        try(java.io.InputStream in=getAssets().open("jet-location.js")){preferenceScript=new String(readScript(in),StandardCharsets.UTF_8);}catch(Exception ignored){}
        try(java.io.InputStream in=getAssets().open("jet-delivery-point.js")){deliveryPointScript=new String(readScript(in),StandardCharsets.UTF_8);}catch(Exception ignored){}
        try(java.io.InputStream in=getAssets().open("jet-expand.js")){expansionScript=new String(readScript(in),StandardCharsets.UTF_8);}catch(Exception ignored){}
        try(java.io.InputStream in=getAssets().open("jet-account.js")){accountScript=new String(readScript(in),StandardCharsets.UTF_8);}catch(Exception ignored){}
        installLocationRestoration();
        String query=getIntent().getStringExtra("query");
        String url=automated()?HOME+"user/add-address":HOME;
        if (!locationOnly && query != null && !query.trim().isEmpty()) url=searchURL(query);
        if(cartOnly) {
            url=HOME+"checkout/cart";
            String saved=getSharedPreferences("digikala-delivery",MODE_PRIVATE).getString("cart-url","");
            if(validCartUrl(saved))url=saved;
            status.setText(AppLanguage.text(DigikalaActivity.this,"سبد سوپرمارکت دیجی‌کالا را باز کنید؛ قیمت‌ها، هزینه‌ها و پیام‌های اصلاح خوانده می‌شوند. برنامه خریدی ثبت نمی‌کند."));
        }
        if(accountOnly){url=HOME+"user/login";status.setText(AppLanguage.text(this,"در صفحهٔ رسمی سوپرمارکت دیجی‌کالا وارد شوید؛ سپس «ورود انجام شد» را بزنید."));}
        if(accountQuote){scanLocation=deliveryChoice.location();scanMode=deliveryChoice.mode();read.setVisibility(android.view.View.GONE);showProgress(AppLanguage.text(this,"بررسی سبد حساب"),AppLanguage.text(this,"خواندن هزینه‌ها بدون تغییر سبد…"));}
        manualLocationChange=locationOnly&&!automated();
        locationBaseline=deliveryChoice.coordinates();
        if(accountQuote)armCartTimeout();
        RetailerSession.navigate(shop,url);
        if(accountQuote)scanHandler.postDelayed(this::captureAccountCart,700);
        if(automated()&&!accountQuote){
            if(deliveryChoice.location().isEmpty()){
                showProgress(AppLanguage.text(DigikalaActivity.this,"موقعیت تحویل را یک‌بار انتخاب کنید"),AppLanguage.text(DigikalaActivity.this,"نشانی را بدون GPS جست‌وجو کنید؛ موقعیت در همین گوشی نگهداری می‌شود."));
                addressFallback.setVisibility(android.view.View.VISIBLE);
            }
        }
        if(appPicker)beginLocationChange();else if(locationOnly)restartLocationPolling();
    }
    private String preference(String command){
        try{JSONObject saved=new JSONObject().put("location",deliveryChoice.location()).put("coordinates",deliveryChoice.coordinates());return "("+preferenceScript+")("+JSONObject.quote(command)+","+saved+")";}catch(Exception e){return "({state:'unavailable'})";}
    }
    private String pageScript(){
        if(jetScript==null)return captureScript;
        try{JSONObject context=new JSONObject().put("store_name",activeStore).put("expected_shop_id",activeShopId);
            return "(()=>{const data=("+jetScript+")("+context+");data.delivery_preference="+preference("read")+";const p=data.delivery_preference;if(p.location)data.location=p.location;if(typeof p.editing==='boolean')data.location_editing=p.editing;data.account="+(accountScript==null?"({status:'unknown',location:''})":"("+accountScript+")()")+";data.checkout="+(checkoutScript==null?"null":checkoutScript)+";return data;})()";
        }catch(Exception e){return captureScript;}
    }
    private void installLocationRestoration(){
        if(preferenceScript==null)return;
        String init=automated()&&DeliveryChoice.validCoordinates(deliveryChoice.coordinates())?preference("restore"):preference("listen");
        if(automated())init=withDeliveryPoint(init);
        if(androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.DOCUMENT_START_SCRIPT)){
            locationHandler=androidx.webkit.WebViewCompat.addDocumentStartJavaScript(shop,init,new java.util.HashSet<>(java.util.Arrays.asList("https://www.digikalajet.com","https://digikalajet.com")));
        }
    }
    private String withDeliveryPoint(String init){
        if(deliveryPointScript==null)return init;
        return "(()=>{const result="+init+";const p="+preference("read")+";if(p.configured&&!p.account_address)("+deliveryPointScript+")(p.coordinates);return result;})()";
    }
    private String locationSnapshot(){
        return "(()=>{const p="+preference("read")+";return {source:'digikala-live-page',retailer:'jet',captured_at:new Date().toISOString(),location:p.location||'',shipment_type:'on_demand',location_editing:p.editing===true,delivery_preference:p,products:[]};})()";
    }
    private void restartLocationPolling(){
        if(!locationOnly||locationCompleted||shop==null)return;
        int epoch=++locationEpoch;stableLocationKey="";scanHandler.postDelayed(()->pollLocation(epoch,0),350);
    }
    private void beginLocationChange(){
        openAddressPicker(new JetAddressClient());
    }
    void openAddressPicker(JetAddressClient client){
        if(shop==null)return;
        if(addressPicker!=null&&addressPicker.isShowing())return;
        ++locationEpoch;manualLocationChange=true;locationRestoreTried=true;sawLocationEditor=false;
        locationBaseline=lastLocationPoint.isEmpty()?deliveryChoice.coordinates():lastLocationPoint;
        if(locationHandler!=null){locationHandler.remove();locationHandler=null;}
        locationOnly=true;locationCompleted=false;scanning=false;addressToApply=null;applyingPickedAddress=false;
        RetailerSession.changingLocation();
        addressPicker=new JetAddressPicker(this,client,new JetAddressPicker.Listener(){
            public void selected(JetAddressClient.Verified address){acceptPickedAddress(address);}
            public void map(){openOfficialAddressSearch();}
            public void cancelled(){setResult(RESULT_CANCELED);finish();}
        });addressPicker.show();
    }
    private void openOfficialAddressSearch(){
        ++locationEpoch;officialLocationEditor=true;manualLocationChange=true;sawLocationEditor=false;closeMap.setVisibility(android.view.View.VISIBLE);
        progressLayer.setVisibility(android.view.View.GONE);shop.setImportantForAccessibility(android.view.View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);read.setVisibility(android.view.View.GONE);
        status.setText(AppLanguage.text(DigikalaActivity.this,"نام شهر و خیابان را جست‌وجو کنید. اگر نقشه یا GPS پاسخ نداد، «بستن نقشه» را بزنید و نشانی را بدون آن انتخاب کنید."));
        // A normal document initializes Jet's own modal/history controller.
        // Injecting MID=add-address-map bypassed that controller and its close callbacks.
        shop.stopLoading();shop.loadUrl(HOME+"user/add-address");restartLocationPolling();
    }
    private void closeOfficialMap(){
        if(shop==null)return;
        ++locationEpoch;officialLocationEditor=false;closeMap.setVisibility(android.view.View.GONE);
        finishGeolocation(false);shop.stopLoading();shop.loadUrl(HOME);beginLocationChange();
    }
    private void acceptPickedAddress(JetAddressClient.Verified address){
        if(shop==null||!address.inService||!DeliveryChoice.validCoordinates(address.point.coordinates)||!DeliveryChoice.usableLabel(address.point.label))return;
        try{
            ++locationEpoch;officialLocationEditor=false;closeMap.setVisibility(android.view.View.GONE);sawLocationEditor=true;captureNotice=false;
            addressToApply=new JSONObject().put("location","ارسال به "+address.point.label).put("coordinates",address.point.coordinates);applyingPickedAddress=true;
            if(androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.DOCUMENT_START_SCRIPT)){
                locationHandler=androidx.webkit.WebViewCompat.addDocumentStartJavaScript(shop,withDeliveryPoint("("+preferenceScript+")('select',"+addressToApply+")"),new java.util.HashSet<>(java.util.Arrays.asList("https://www.digikalajet.com","https://digikalajet.com")));
            }
            final int epoch=locationEpoch;scanHandler.postDelayed(()->{
                if(epoch==locationEpoch&&applyingPickedAddress&&!isFinishing()){
                    ++locationEpoch;addressToApply=null;applyingPickedAddress=false;shop.stopLoading();
                    status.setText(AppLanguage.text(DigikalaActivity.this,"پاسخ سوپرمارکت دیجی‌کالا برای ثبت موقعیت نرسید؛ دوباره تلاش کنید."));showProgress(AppLanguage.text(DigikalaActivity.this,"ثبت موقعیت کامل نشد"),AppLanguage.text(DigikalaActivity.this,"اتصال به سوپرمارکت دیجی‌کالا کامل نشد. نشانی انتخاب‌شده هنوز در برنامه تأیید نشده است."));addressFallback.setVisibility(android.view.View.VISIBLE);
                }
            },22000);
            status.setText(AppLanguage.text(DigikalaActivity.this,"در حال ثبت و بررسی موقعیت انتخاب‌شده در سوپرمارکت دیجی‌کالا…"));showProgress(AppLanguage.text(DigikalaActivity.this,"تأیید موقعیت انتخاب‌شده"),AppLanguage.text(DigikalaActivity.this,"سوپرمارکت دیجی‌کالا خدمات این نقطه را تأیید کرده است؛ در حال آماده‌سازی جست‌وجو…"));
            RetailerSession.cancelPendingNavigation(shop);shop.stopLoading();shop.loadUrl(HOME+"user/add-address");
        }catch(Exception e){status.setText(AppLanguage.text(DigikalaActivity.this,"ثبت موقعیت کامل نشد؛ نشانی را دوباره انتخاب کنید."));beginLocationChange();}
    }
    private void writePickedAddress(){
        if(addressToApply==null||shop==null)return;int epoch=locationEpoch;
        String script="(()=>{const p="+preference("read")+";if(p.configured&&p.coordinates==="+JSONObject.quote(addressToApply.optString("coordinates"))+")return {already_loaded:true};return ("+preferenceScript+")('select',"+addressToApply+");})()";
        shop.evaluateJavascript(script,raw->{
            if(epoch!=locationEpoch||shop==null||isFinishing())return;
            try{Object value=new JSONTokener(raw).nextValue();if(!(value instanceof JSONObject))throw new IllegalStateException();JSONObject applied=(JSONObject)value;
                if(!applied.optBoolean("changed")&&!applied.optBoolean("already_loaded"))throw new IllegalStateException();
                addressToApply=null;if(locationHandler!=null){locationHandler.remove();locationHandler=null;}
                manualLocationChange=false;
                if(applied.optBoolean("already_loaded")){applyingPickedAddress=false;restartLocationPolling();}else shop.reload();
            }catch(Exception e){addressToApply=null;applyingPickedAddress=false;status.setText(AppLanguage.text(DigikalaActivity.this,"سوپرمارکت دیجی‌کالا موقعیت را ذخیره نکرد؛ دوباره انتخاب کنید."));beginLocationChange();}
        });
    }
    private boolean stableLocation(String location,String point){
        String key=DeliveryChoice.label(location)+"|"+point;long now=System.currentTimeMillis();
        if(!key.equals(stableLocationKey)){stableLocationKey=key;stableLocationSince=now;return false;}
        return now-stableLocationSince>=450;
    }
    private void pollLocation(int epoch,int attempts){
        if(epoch!=locationEpoch||locationCompleted||!locationOnly||scanning||shop==null||isFinishing()||isDestroyed()||addressToApply!=null||applyingPickedAddress||addressPicker!=null&&addressPicker.isShowing())return;
        shop.evaluateJavascript(locationSnapshot(),raw->{
            if(epoch!=locationEpoch||locationCompleted||!locationOnly||scanning||shop==null||isFinishing()||isDestroyed())return;
            boolean replay=false;
            try{
                Object value=new JSONTokener(raw).nextValue();if(value instanceof JSONObject){
                    JSONObject data=(JSONObject)value,p=data.optJSONObject("delivery_preference");
                    if(p==null||"wrong-origin".equals(p.optString("state"))){scanHandler.postDelayed(()->pollLocation(epoch,attempts+1),700);return;}
                    String location=DeliveryChoice.label(data.optString("location")),point=p.optString("coordinates");
                    boolean validPoint=DeliveryChoice.validCoordinates(point),configured=p!=null&&p.optBoolean("configured")&&validPoint&&DeliveryChoice.usableLabel(location);
                    replay="ok".equals(p.optString("state"))&&!p.optBoolean("has_address_record")&&!manualLocationChange;
                    if(validPoint){lastLocationPoint=point;if(manualLocationChange&&!DeliveryChoice.validCoordinates(locationBaseline))locationBaseline=point;}
                    boolean editing=p!=null&&p.optBoolean("editing"),blocking=p!=null&&(p.optBoolean("map_open")||p.optBoolean("picker_open"));
                    if(editing)sawLocationEditor=true;
                    boolean changed=validPoint&&DeliveryChoice.validCoordinates(locationBaseline)&&!DeliveryChoice.sameCoordinates(point,locationBaseline);
                    boolean pendingManual=manualLocationChange&&!sawLocationEditor&&!changed;
                    // A committed preference can outlive the add-address route. A
                    // visible map/picker remains a barrier; its URL alone is not.
                    if(configured&&!blocking&&(!editing||changed||!manualLocationChange)&&!pendingManual){
                        if(stableLocation(location,point)){data.put("location_editing",false);completeCapture(data,"on_demand");return;}
                    }else{
                        stableLocationKey="";
                        if(!editing&&!manualLocationChange){
                            boolean emptyPreference="ok".equals(p.optString("state"))&&!p.optBoolean("has_address_record");
                            boolean headerConfirmed=emptyPreference&&deliveryChoice.isJet()&&deliveryChoice.matches(location,"on_demand")&&DeliveryChoice.usableLabel(location)&&!validPoint;
                            boolean retained=emptyPreference&&!RetailerSession.deliveryLocation().isEmpty()&&!validPoint;
                            if(headerConfirmed||retained){if(retained)data.put("location",RetailerSession.deliveryLocation());completeCapture(data,"on_demand");return;}
                            if(!locationRestoreTried&&automated()&&DeliveryChoice.validCoordinates(deliveryChoice.coordinates())){
                                locationRestoreTried=true;
                                shop.evaluateJavascript(preference("restore"),restored->{
                                    if(epoch!=locationEpoch||locationCompleted||shop==null||isFinishing())return;
                                    try{Object r=new JSONTokener(restored).nextValue();if(r instanceof JSONObject&&((JSONObject)r).optBoolean("changed")&&!restoreReloaded){restoreReloaded=true;shop.reload();}}catch(Exception ignored){}
                                    scanHandler.postDelayed(()->pollLocation(epoch,attempts+1),700);
                                });return;
                            }
                        }
                    }
                    if(manualLocationChange){status.setText(configured?AppLanguage.text(DigikalaActivity.this,"موقعیت ثبت‌شده پیدا شد؛ در حال تأیید…"):editing?AppLanguage.text(DigikalaActivity.this,"پس از ثبت موقعیت در سوپرمارکت دیجی‌کالا، برنامه آن را خودکار می‌خواند."):AppLanguage.text(DigikalaActivity.this,"در حال بررسی موقعیت ثبت‌شده در سوپرمارکت دیجی‌کالا…"));}
                    else if(automated()){
                        if(!configured&&attempts>=5&&deliveryChoice.location().isEmpty()){beginLocationChange();return;}
                        boolean invalid=p.optBoolean("invalid_address");
                        showProgress(invalid?AppLanguage.text(DigikalaActivity.this,"موقعیت نیاز به اصلاح دارد"):configured?AppLanguage.text(DigikalaActivity.this,"تأیید موقعیت ثبت‌شده"):AppLanguage.text(DigikalaActivity.this,"بررسی موقعیت سوپرمارکت دیجی‌کالا"),invalid?AppLanguage.text(DigikalaActivity.this,"سوپرمارکت دیجی‌کالا مختصات این آدرس را معتبر نمی‌داند؛ از «تغییر موقعیت» آن را اصلاح کنید."):configured?AppLanguage.text(DigikalaActivity.this,"اطلاعات موقعیت دریافت شد؛ در حال تأیید پایداری انتخاب…"):AppLanguage.text(DigikalaActivity.this,"منتظر اطلاعات آدرس انتخاب‌شده در سوپرمارکت دیجی‌کالا…"));
                        if(invalid||attempts>=12||deliveryChoice.location().isEmpty())addressFallback.setVisibility(android.view.View.VISIBLE);
                    }
                }
            }catch(Exception ignored){}
            if(replay&&attempts<20&&locationScript!=null&&!deliveryChoice.location().isEmpty()){
                shop.evaluateJavascript(locationScript,ignored->{if(epoch==locationEpoch&&!locationCompleted)scanHandler.postDelayed(()->pollLocation(epoch,attempts+1),700);});
            }else scanHandler.postDelayed(()->pollLocation(epoch,attempts+1),700);
        });
    }

    private byte[] readScript(java.io.InputStream input) throws java.io.IOException {
        java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
        byte[] buffer=new byte[8192];int n;
        while((n=input.read(buffer))!=-1) out.write(buffer,0,n);
        return out.toByteArray();
    }
    private void capture() {
        if (captureScript==null || !retailer(Uri.parse(shop.getUrl()==null?"":shop.getUrl()))) return;
        captureNotice=false;read.setEnabled(false);
        shop.evaluateJavascript(pageScript(), raw -> {
            if(isFinishing() || isDestroyed() || shop==null) return;
            read.setEnabled(true);
            try {
                Object parsed=new JSONTokener(raw).nextValue();
                if (!(parsed instanceof JSONObject)) throw new IllegalArgumentException();
                JSONObject data=(JSONObject)parsed;
                if (data.toString().getBytes(StandardCharsets.UTF_8).length>500_000) throw new IllegalArgumentException();
                JSONObject registered=data.optJSONObject("delivery_preference");
                if(registered!=null&&registered.optBoolean("invalid_address")){
                    captureNotice=true;status.setText(AppLanguage.text(DigikalaActivity.this,"سوپرمارکت دیجی‌کالا مختصات این آدرس را معتبر نمی‌داند؛ از «تغییر موقعیت» آن را اصلاح کنید."));return;
                }
                if(registered!=null&&registered.optBoolean("configured")&&!registered.optBoolean("map_open")&&!registered.optBoolean("picker_open"))data.put("location_editing",false);
                if(data.optBoolean("location_editing",false)) {
                    RetailerSession.changingLocation();status.setText(AppLanguage.text(DigikalaActivity.this,"انتخاب آدرس را تمام کنید؛ سپس به کالاها برگردید."));return;
                }
                if (!locationOnly && !cartOnly && !data.isNull("error")) { status.setText(data.optString("error")); return; }
                rememberCheckout(data);
                String location=DeliveryChoice.label(data.optString("location",""));
                String observed=data.optString("shipment_type","");
                if(!RetailerSession.mode(observed)) observed=RetailerSession.deliveryMode();
                boolean fromSession=location.isEmpty() && !RetailerSession.deliveryLocation().isEmpty();
                if(fromSession) {
                    location=RetailerSession.deliveryLocation();
                    data.put("location",location);data.put("location_source","retained-session");
                } else data.put("location_source","page");
                if(!DeliveryChoice.usableLabel(location)) {captureNotice=true;status.setText(AppLanguage.text(DigikalaActivity.this,"یک‌بار آدرس را از «تغییر موقعیت» انتخاب کنید؛ در جست‌وجوهای بعدی حفظ می‌شود."));return;}
                // A missing header does not erase a delivery choice confirmed in this same tab.
                boolean sameSession=location.equals(RetailerSession.deliveryLocation()) && RetailerSession.mode(observed);
                if(!locationOnly && (sameSession || deliveryChoice.matches(location,observed))) {
                    completeCapture(data,observed);return;
                }
                if(RetailerSession.mode(observed)) {
                    completeCapture(data,observed);return;
                }
                final String selectedLocation=location;
                final String currentMode=observed;
                LinearLayout form=new LinearLayout(this); form.setOrientation(LinearLayout.VERTICAL); form.setPadding(32,8,32,8);
                TextView label=new TextView(this); label.setText(AppLanguage.text(DigikalaActivity.this,"آدرس نمایش‌داده‌شده در سوپرمارکت دیجی‌کالا:\n")+location+AppLanguage.text(DigikalaActivity.this,"\n\nکدام روش ارسال در فروشگاه انتخاب شده است؟")); form.addView(label);
                android.widget.RadioGroup modes=new android.widget.RadioGroup(this);
                android.widget.RadioButton instant=new android.widget.RadioButton(this); instant.setText(AppLanguage.text(DigikalaActivity.this,"ارسال فوری")); instant.setId(R.id.delivery_instant); modes.addView(instant);
                android.widget.RadioButton scheduled=new android.widget.RadioButton(this); scheduled.setText(AppLanguage.text(DigikalaActivity.this,"ارسال زمان‌دار")); scheduled.setId(R.id.delivery_scheduled); modes.addView(scheduled); form.addView(modes);
                if(RetailerSession.mode(currentMode)) modes.check("on_demand".equals(currentMode)?R.id.delivery_instant:R.id.delivery_scheduled);
                // First selection, explicit change, or a different retailer context needs confirmation.
                AlertDialog dialog=new AlertDialog.Builder(this).setTitle(locationOnly ? AppLanguage.text(DigikalaActivity.this,"ثبت آدرس تحویل") : AppLanguage.text(DigikalaActivity.this,"خواندن قیمت‌های روز"))
                    .setView(form).setPositiveButton(AppLanguage.text(DigikalaActivity.this,"ادامه"),null).setNegativeButton(AppLanguage.text(DigikalaActivity.this,"انصراف"),null).create();
                dialog.setOnShowListener(v -> {AppAppearance.dialogButtons(dialog);dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(b -> {
                    if (modes.getCheckedRadioButtonId()==-1) { label.setText(AppLanguage.text(DigikalaActivity.this,"روش ارسال فعلی سوپرمارکت دیجی‌کالا را انتخاب کنید.\n")+selectedLocation); return; }
                    try {
                        String selectedMode=modes.getCheckedRadioButtonId()==R.id.delivery_instant?"on_demand":"scheduled";
                        if(RetailerSession.mode(currentMode) && !currentMode.equals(selectedMode)) {
                            label.setText(AppLanguage.text(DigikalaActivity.this,"روش ارسال فعلی فروشگاه ")+("scheduled".equals(currentMode)?AppLanguage.text(DigikalaActivity.this,"زمان‌دار"):AppLanguage.text(DigikalaActivity.this,"فوری"))+AppLanguage.text(DigikalaActivity.this," است؛ همان گزینه را انتخاب کنید یا ابتدا آن را در سوپرمارکت دیجی‌کالا تغییر دهید."));return;
                        }
                        deliveryChoice.remember(selectedLocation,selectedMode);
                        completeCapture(data,selectedMode);dialog.dismiss();
                    } catch(Exception error) { status.setText(AppLanguage.text(DigikalaActivity.this,"اطلاعات کالا خوانده نشد؛ دوباره جست‌وجو کنید."));dialog.dismiss(); }
                });});dialog.show();
            } catch(Exception error) { status.setText(AppLanguage.text(DigikalaActivity.this,"صفحه خوانده نشد؛ جست‌وجوی کالا را باز کنید و دوباره تلاش کنید.")); }
        });
    }
    private void updateStatus() {
        if(scanning || captureNotice) return;
        String location=RetailerSession.deliveryLocation();
        if(!location.isEmpty()) status.setText(AppLanguage.text(DigikalaActivity.this,"آدرس تحویل: ")+location+" · "+("scheduled".equals(RetailerSession.deliveryMode())?AppLanguage.text(DigikalaActivity.this,"زمان‌دار"):AppLanguage.text(DigikalaActivity.this,"فوری"))+AppLanguage.text(DigikalaActivity.this,"؛ جست‌وجوی کالا آماده است."));
        else status.setText(locationOnly?AppLanguage.text(DigikalaActivity.this,"آدرس و روش ارسال را در سوپرمارکت دیجی‌کالا انتخاب کنید و «ثبت موقعیت» را بزنید."):AppLanguage.text(DigikalaActivity.this,"آدرس در سوپرمارکت دیجی‌کالا حفظ می‌شود؛ برای عوض کردن آن «تغییر موقعیت» را بزنید."));
    }
    private void addAction(LinearLayout row,Button button){
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.setMargins(AppAppearance.dp(this,4),AppAppearance.dp(this,4),AppAppearance.dp(this,4),AppAppearance.dp(this,4));row.addView(button,p);
    }
    private void buildProgress(FrameLayout parent) {
        progressLayer=new LinearLayout(this);progressLayer.setOrientation(LinearLayout.VERTICAL);progressLayer.setGravity(android.view.Gravity.CENTER);progressLayer.setPadding(AppAppearance.dp(this,16),AppAppearance.dp(this,12),AppAppearance.dp(this,16),AppAppearance.dp(this,12));
        int paper=AppAppearance.paper(this);progressLayer.setBackgroundColor(paper);
        scrollSpinner=new ProgressBar(this);scrollSpinner.setIndeterminate(true);
        int size=(int)(48*getResources().getDisplayMetrics().density);progressLayer.addView(scrollSpinner,new LinearLayout.LayoutParams(size,size));
        progressDetail=new TextView(this);progressDetail.setTextSize(17);progressDetail.setGravity(android.view.Gravity.CENTER);progressDetail.setPadding(0,20,0,20);
        progressLayer.addView(progressDetail,new LinearLayout.LayoutParams(-1,-2));
        progressBar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(autoItems==null?1:autoItems.length());progressLayer.addView(progressBar,new LinearLayout.LayoutParams(-1,-2));
        progressCount=new TextView(this);progressCount.setTextSize(14);progressCount.setGravity(android.view.Gravity.CENTER);progressCount.setPadding(0,12,0,12);progressLayer.addView(progressCount,new LinearLayout.LayoutParams(-1,-2));
        taskRows=new LinearLayout(this);taskRows.setOrientation(LinearLayout.VERTICAL);
        taskScroll=new android.widget.ScrollView(this);taskScroll.addView(taskRows,new android.widget.ScrollView.LayoutParams(-1,-2));
        progressLayer.addView(taskScroll,new LinearLayout.LayoutParams(-1,0,1));
        taskScroll.setVisibility(android.view.View.GONE);progressCount.setVisibility(android.view.View.GONE);progressBar.setVisibility(android.view.View.GONE);
        addressFallback=new Button(this);addressFallback.setText(AppLanguage.text(DigikalaActivity.this,"انتخاب نشانی بدون GPS"));addressFallback.setVisibility(android.view.View.GONE);addressFallback.setOnClickListener(v->beginLocationChange());AppAppearance.button(addressFallback,true);progressLayer.addView(addressFallback,new LinearLayout.LayoutParams(-1,-2));
        progressLayer.setVisibility(android.view.View.GONE);parent.addView(progressLayer,new FrameLayout.LayoutParams(-1,-1));
    }
    private String fa(int n){return AppLanguage.number(this,n);}
    private void showProgress(String title,String detail) {
        if(inlineSearch)inlineDetail="search".equals(title)?"":detail;
        if(!automated()||progressLayer==null||shop==null||isFinishing()||isDestroyed())return;
        progressLayer.setVisibility(android.view.View.VISIBLE);shop.setImportantForAccessibility(android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        boolean searching="search".equals(title)||scanning&&!cartReadStarted&&! "checkout".equals(title);
        progressDetail.setVisibility(searching?android.view.View.GONE:android.view.View.VISIBLE);
        if(!searching){progressDetail.setText(AppLanguage.text(this,detail));clearTaskTyping();}
        progressCount.setVisibility(searching?android.view.View.VISIBLE:android.view.View.GONE);
        progressBar.setVisibility(searching?android.view.View.VISIBLE:android.view.View.GONE);
        if(searching){progressBar.setProgress(autoIndex);if(!"search".equals(title)&&autoItems!=null)progressCount.setText(fa(autoIndex)+AppLanguage.text(this," از ")+fa(autoItems.length())+AppLanguage.text(this," قلم تکمیل شده"));}
    }
    private void updateSearchTasks(JSONArray tasks){
        if(inlineSearch){inlineTasks=tasks;if(inlineHandedOff)return;}
        if(taskRows==null||isFinishing()||isDestroyed())return;
        java.util.HashSet<String> live=new java.util.HashSet<>();
        for(int i=0;i<tasks.length();i++){
            JSONObject task=tasks.optJSONObject(i);if(task==null)continue;
            String id=task.optString("id",String.valueOf(i));live.add(id);
            ProgressTyping typing=taskTyping.get(id);
            if(typing==null){
                TextView row=new TextView(this);row.setTextSize(14);row.setGravity(android.view.Gravity.START);
                row.setPadding(4,5,4,5);taskRows.addView(row,new LinearLayout.LayoutParams(-1,-2));
                typing=new ProgressTyping(row);taskTyping.put(id,typing);
            }
            String store=task.optString("store");
            String label="● "+task.optString("name")+" · "+(store.isEmpty()?AppLanguage.text(this,"شناسایی فروشگاه‌ها"):store)+" · "+fa(task.optInt("products"))+AppLanguage.text(this," کالا");
            typing.show(label,false);
        }
        java.util.Iterator<java.util.Map.Entry<String,ProgressTyping>> iterator=taskTyping.entrySet().iterator();
        while(iterator.hasNext()){java.util.Map.Entry<String,ProgressTyping> e=iterator.next();if(!live.contains(e.getKey())){e.getValue().stop();taskRows.removeView(e.getValue().view());iterator.remove();}}
        taskScroll.setVisibility(taskTyping.isEmpty()?android.view.View.GONE:android.view.View.VISIBLE);
    }
    private void clearTaskTyping(){
        for(ProgressTyping typing:taskTyping.values())typing.stop();taskTyping.clear();
        if(taskRows!=null)taskRows.removeAllViews();if(taskScroll!=null)taskScroll.setVisibility(android.view.View.GONE);
    }
    private void completeCapture(JSONObject data,String mode) throws org.json.JSONException {
        if(locationCompleted)return;locationCompleted=true;++locationEpoch;
        rememberCheckout(data);
        JSONObject preference=data.optJSONObject("delivery_preference");String point=preference==null?"":preference.optString("coordinates");
        if(!DeliveryChoice.validCoordinates(point))point=RetailerSession.deliveryCoordinates();
        RetailerSession.confirmJetDelivery(data.optString("location",""),point);
        if(autoItems!=null && locationOnly) {
            scanLocation=RetailerSession.deliveryLocation();scanMode=mode;scanCoordinates=RetailerSession.deliveryCoordinates();locationOnly=false;scanning=true;if(!SearchForegroundService.start(this))android.widget.Toast.makeText(this,AppLanguage.text(this,"این گوشی اجازهٔ اجرای جست‌وجو در پس‌زمینه را نداد؛ برنامه را باز نگه دارید."),android.widget.Toast.LENGTH_LONG).show();showProgress(AppLanguage.text(DigikalaActivity.this,"آدرس بازیابی شد"),AppLanguage.text(DigikalaActivity.this,"آماده‌سازی جست‌وجوی کالاها…"));
            read.setVisibility(android.view.View.GONE);
            if(DeliveryChoice.validCoordinates(point)){
                final String fixedPoint=point;addressFallback.setVisibility(android.view.View.GONE);
                try{searchPool=new JetSearchPool(this,(ViewGroup)shop.getParent(),autoItems,fixedPoint,withDeliveryPoint(preference("restore")),new JetSearchPool.Listener(){
                    public void progress(int done,int products,int stores,int active,String detail){
                        autoIndex=done;inlineMetrics=true;inlineProducts=products;inlineStores=stores;inlineWorkers=active;showProgress("search","");
                        progressCount.setText(fa(done)+AppLanguage.text(DigikalaActivity.this," از ")+fa(autoItems.length())+AppLanguage.text(DigikalaActivity.this," قلم · ")+fa(products)+AppLanguage.text(DigikalaActivity.this," کالا · ")+fa(stores)+AppLanguage.text(DigikalaActivity.this," فروشگاه · ")+fa(active)+AppLanguage.text(DigikalaActivity.this," صفحهٔ هم‌زمان"));
                    }
                    public void tasks(JSONArray tasks){updateSearchTasks(tasks);}
                    public void complete(JSONArray items,JSONArray quotes,JSONObject resources){if(!scanLocation.equals(RetailerSession.deliveryLocation())||!scanMode.equals(RetailerSession.deliveryMode())){finishAutoError("موقعیت تغییر کرد؛ دوباره جست‌وجو کنید.");return;}autoResults=items;searchResources=resources;for(int n=0;n<quotes.length();n++)checkoutQuotes.put(quotes.optJSONObject(n));finishAuto();}
                    public void failed(String error){finishAutoError(error);}
                });searchPool.useCachedFees(getIntent().getStringExtra("fee_cache"));searchPool.setForeground(activityResumed||SearchForegroundService.isActive());searchPool.start();}catch(Exception e){finishAutoError("آماده‌سازی جست‌وجوی کالاها ناموفق بود.");}
            }else scanHandler.postDelayed(this::nextSearch,500);
            handoffInlineSearch();return;
        }
        data.put("checkout_only",cartOnly);
        data.put("shipment_type",mode);data.remove("delivery_modes");
        data.put("item_id",itemId==null?"":itemId);data.put("location_only",locationOnly);
        if(locationOnly) data.put("products",new org.json.JSONArray());
        CookieManager.getInstance().flush();
        setResult(RESULT_OK,new Intent().putExtra("live_data",data.toString()));finish();
    }
    private boolean changedDelivery(JSONObject data){
        JSONObject pref=data.optJSONObject("delivery_preference");
        String current=pref==null?"":pref.optString("coordinates"),expected=DeliveryChoice.validCoordinates(scanCoordinates)?scanCoordinates:RetailerSession.deliveryCoordinates();
        if(DeliveryChoice.validCoordinates(current)&&DeliveryChoice.validCoordinates(expected))return !DeliveryChoice.sameCoordinates(current,expected);
        String label=DeliveryChoice.label(data.optString("location"));return DeliveryChoice.usableLabel(label)&&!label.equals(scanLocation);
    }
    private String fingerprint(JSONObject data) {
        JSONArray products=data.optJSONArray("products");if(products==null||products.length()==0)return "";
        StringBuilder value=new StringBuilder();
        for(int i=0;i<Math.min(8,products.length());i++) {JSONObject p=products.optJSONObject(i);if(p!=null)value.append(p.optString("title")).append(':').append(p.optLong("regular_price")).append('|');}
        return value.toString();
    }
    private boolean autoSearchUnavailable(){return (isFinishing()||isDestroyed())&&!(scanning&&SearchForegroundService.isActive());}
    private void nextSearch() {
        if(!scanning || autoSearchUnavailable() || shop==null)return;
        if(!scanLocation.equals(RetailerSession.deliveryLocation()) || !scanMode.equals(RetailerSession.deliveryMode())) {finishAutoError("موقعیت یا روش ارسال تغییر کرد؛ دوباره تلاش کنید.");return;}
        if(autoIndex>=autoItems.length()) {finishAuto();return;}
        JSONObject item=autoItems.optJSONObject(autoIndex);autoQuery=item.optString("query",item.optString("name"));
        collectedProducts=new JSONArray();collectedKeys=new java.util.HashSet<>();showProgress(AppLanguage.text(DigikalaActivity.this,"جست‌وجوی «")+autoQuery+"»",AppLanguage.text(DigikalaActivity.this,"دریافت قیمت‌ها و فروشگاه‌های قابل مشاهده…"));
        status.setText(AppLanguage.text(DigikalaActivity.this,"در حال جست‌وجوی «")+autoQuery+"» ("+java.text.NumberFormat.getInstance(new java.util.Locale("fa")).format(autoIndex+1)+AppLanguage.text(DigikalaActivity.this," از ")+java.text.NumberFormat.getInstance(new java.util.Locale("fa")).format(autoItems.length())+")…");
        String url=shop.getUrl();String q=url==null?null:Uri.parse(url).getQueryParameter("q");sameQuery=autoQuery.equals(q);
        scanStarted=System.currentTimeMillis();queryStarted=scanStarted;expandedStores.clear();activeStore="";activeShopId="";globalScrolls=0;completedStores=0;seenStores.clear();returningToGlobal=false;lastFingerprint="";stableCount=0;
        shop.evaluateJavascript(pageScript(),raw->{
            if(!scanning || shop==null)return;
            try {Object d=new JSONTokener(raw).nextValue();priorFingerprint=d instanceof JSONObject?fingerprint((JSONObject)d):"";}catch(Exception e){priorFingerprint="";}
            RetailerSession.navigate(shop,searchURL(autoQuery));
            scanHandler.postDelayed(this::pollSearch,700);
        });
    }
    private void pollSearch() {
        if(!scanning || autoSearchUnavailable() || shop==null)return;
        if(!scanLocation.equals(RetailerSession.deliveryLocation()) || !scanMode.equals(RetailerSession.deliveryMode())) {finishAutoError("موقعیت یا روش ارسال تغییر کرد؛ دوباره تلاش کنید.");return;}
        if(System.currentTimeMillis()-scanStarted>20000) {if(!activeStore.isEmpty()){returnToGlobal();return;}recordSearch(collectedProducts,"نتیجه قابل خواندن پیدا نشد یا جست‌وجو تمام نشد.");return;}
        String url=shop.getUrl();String query=url==null?null:Uri.parse(url).getQueryParameter("q");
        if(!activeStore.isEmpty()){
            if(!"/search/shop".equals(Uri.parse(url).getPath())||Uri.parse(url).getQueryParameter("shopId")==null){scanHandler.postDelayed(this::pollSearch,400);return;}
            activeShopId=Uri.parse(url).getQueryParameter("shopId");
        }
        if(!autoQuery.equals(query)) {scanHandler.postDelayed(this::pollSearch,400);return;}
        shop.evaluateJavascript(pageScript(),raw->{
            if(!scanning || shop==null)return;
            try {
                Object obj=new JSONTokener(raw).nextValue();JSONObject data=obj instanceof JSONObject?(JSONObject)obj:null;
                if(data!=null && !data.optBoolean("location_editing",false)) {
                    String location=DeliveryChoice.label(data.optString("location",""));
                    if(changedDelivery(data)) {finishAutoError("موقعیت نمایش‌داده‌شده تغییر کرد؛ دوباره تلاش کنید.");return;}
                    JSONArray groups=data.optJSONArray("shops");
                    if(!activeStore.isEmpty()&&groups!=null&&groups.length()>0){scanHandler.postDelayed(this::pollSearch,400);return;}
                    String fp=fingerprint(data);
                    if(!fp.isEmpty() && fp.equals(lastFingerprint))stableCount++;else {lastFingerprint=fp;stableCount=0;}
                    if(!fp.isEmpty() && stableCount>=2 && System.currentTimeMillis()-scanStarted>=1600 && (sameQuery || priorFingerprint.isEmpty() || !fp.equals(priorFingerprint) || !activeStore.isEmpty() || (activeStore.isEmpty()&&groups!=null&&groups.length()>0))) {
                        quietScrolls=0;scrollSteps=0;
                        collectPage(data);return;
                    }
                }
            } catch(Exception ignored) {}
            scanHandler.postDelayed(this::pollSearch,400);
        });
    }
    private void collectPage(JSONObject data) {
        if(!scanning || shop==null)return;
        if(!scanLocation.equals(RetailerSession.deliveryLocation()) || !scanMode.equals(RetailerSession.deliveryMode())) {finishAutoError("موقعیت یا روش ارسال تغییر کرد؛ دوباره تلاش کنید.");return;}
        String observedLocation=DeliveryChoice.label(data.optString("location",""));
        if(data.optBoolean("location_editing",false) || changedDelivery(data)) {finishAutoError("موقعیت نمایش‌داده‌شده تغییر کرد؛ دوباره تلاش کنید.");return;}
        rememberCheckout(data);
        JSONArray products=data.optJSONArray("products");int before=collectedProducts.length();
        if(products!=null) for(int i=0;i<products.length() && collectedProducts.length()<1000;i++) {
            JSONObject p=products.optJSONObject(i);if(p==null)continue;
            if(activeStore.isEmpty()&&expandedStores.contains(p.optString("store_name")))continue;
            String key=p.optString("title")+"\u0000"+p.optString("store_id")+"|"+p.optString("store_name")+"|"+p.optString("url")+"|"+p.optLong("regular_price")+"|"+p.optLong("promo_price");
            if(collectedKeys.add(key)) collectedProducts.put(p);
        }
        quietScrolls=before==collectedProducts.length()?quietScrolls+1:0;
        JSONArray stores=data.optJSONArray("shops");
        if(activeStore.isEmpty()&&stores!=null){
            for(int n=0;n<stores.length();n++){JSONObject g=stores.optJSONObject(n);if(g!=null&&!g.optString("name").isEmpty())seenStores.add(g.optString("name"));}
            for(int n=0;n<stores.length();n++){JSONObject g=stores.optJSONObject(n);if(g==null)continue;String name=g.optString("name");
                if(name.isEmpty()||expandedStores.contains(name))continue;
                if(expandedStores.size()>=40){recordSearch(collectedProducts,"بررسی به سقف ۴۰ فروشگاه رسید؛ پوشش کامل تأیید نیست.");return;}
                expandStore(name,data);return;
            }
        }
        showProgress(AppLanguage.text(DigikalaActivity.this,"مقایسه «")+autoQuery+"»",(activeStore.isEmpty()?AppLanguage.text(DigikalaActivity.this,"یافتن فروشگاه‌های بیشتر"):(AppLanguage.text(DigikalaActivity.this,"فروشگاه «")+activeStore+"»"))+AppLanguage.text(DigikalaActivity.this," · پیمایش ")+fa(scrollSteps+1)+AppLanguage.text(DigikalaActivity.this,"؛ ")+fa(completedStores)+AppLanguage.text(DigikalaActivity.this," از ")+fa(seenStores.size())+AppLanguage.text(DigikalaActivity.this," فروشگاه شناسایی‌شده تکمیل شد…"));
        if(collectedProducts.length()>=1000 || System.currentTimeMillis()-queryStarted>300000) {
            recordSearch(collectedProducts,"بررسی نتایج به سقف زمانی یا تعداد رسید؛ ممکن است کامل نباشد.");return;
        }
        if(++scrollSteps>=120||System.currentTimeMillis()-scanStarted>90000){finishSearchPage("سقف پیمایش این صفحه رسید؛ پوشش کامل تأیید نیست.");return;}
        // Scroll both the document and any independently scrollable result container.
        shop.evaluateJavascript("(()=>{window.scrollBy(0,Math.max(400,innerHeight*.8));for(const e of document.querySelectorAll('*'))if(e.scrollHeight>e.clientHeight+200&&e.clientHeight>200&&['auto','scroll'].includes(getComputedStyle(e).overflowY))e.scrollTop+=Math.max(400,e.clientHeight*.8);return true})()", ignored ->
            scanHandler.postDelayed(() -> {
                if(!scanning || shop==null)return;
                shop.evaluateJavascript("(()=>{const els=[document.scrollingElement,...document.querySelectorAll('*')].filter(e=>e&&e.scrollHeight>e.clientHeight+200&&e.clientHeight>200&&(['auto','scroll'].includes(getComputedStyle(e).overflowY)||e===document.scrollingElement));return els.some(e=>e.scrollTop+e.clientHeight<e.scrollHeight-20)})()", more -> {
                    if(!scanning || shop==null)return;
                    if("false".equals(more) && quietScrolls>=3) {finishSearchPage("کامل بودن نتایج فروشگاه قابل تأیید نیست.");return;}
                    shop.evaluateJavascript(pageScript(),raw -> {
                        if(!scanning || shop==null)return;
                        try {Object obj=new JSONTokener(raw).nextValue();if(obj instanceof JSONObject) {collectPage((JSONObject)obj);return;}}catch(Exception ignored2) {}
                        finishSearchPage("خواندن بخشی از نتایج ناموفق بود.");
                    });
                });
            },900));
    }
    private void finishSearchPage(String note){if(!activeStore.isEmpty())returnToGlobal();else recordSearch(collectedProducts,note);}
    private void expandStore(String name,JSONObject snapshot){
        activeStore=name;activeShopId="";expandedStores.add(name);priorFingerprint=fingerprint(snapshot);sameQuery=false;
        for(int i=collectedProducts.length()-1;i>=0;i--)if(name.equals(collectedProducts.optJSONObject(i).optString("store_name")))collectedProducts.remove(i);
        // Only activate the observed public “view all” navigation, never a product/cart button.
        String script=expansionScript==null?"false":"("+expansionScript+")("+JSONObject.quote(name)+")";
        showProgress(AppLanguage.text(DigikalaActivity.this,"خواندن همه نتایج فروشگاه"),AppLanguage.text(DigikalaActivity.this,"باز کردن «")+name+AppLanguage.text(DigikalaActivity.this,"» برای بررسی کالاهای بعد از ردیف اول…"));
        scanStarted=System.currentTimeMillis();lastFingerprint="";stableCount=0;
        shop.evaluateJavascript(script,raw->{if(!scanning||shop==null)return;if(!"true".equals(raw)){returnToGlobal();return;}scanHandler.postDelayed(this::pollSearch,700);});
    }
    private void returnToGlobal(){
        if(!scanning||shop==null)return;
        completedStores++;activeStore="";activeShopId="";returningToGlobal=true;sameQuery=false;
        shop.evaluateJavascript(pageScript(),raw->{
            if(!scanning||shop==null)return;
            try{Object d=new JSONTokener(raw).nextValue();priorFingerprint=d instanceof JSONObject?fingerprint((JSONObject)d):"";}catch(Exception e){priorFingerprint="";}
            scanStarted=System.currentTimeMillis();lastFingerprint="";stableCount=0;
            RetailerSession.navigate(shop,searchURL(autoQuery));scanHandler.postDelayed(this::pollSearch,700);
        });
    }
    private void recordSearch(JSONArray products,String error) {
        try {
            JSONObject item=autoItems.getJSONObject(autoIndex),entry=new JSONObject();
            entry.put("id",item.getString("id"));entry.put("products",products==null?new JSONArray():products);entry.put("error",error);
            autoResults.put(entry);autoIndex++;nextSearch();
        } catch(Exception e) {finishAutoError("خواندن نتایج ناموفق بود.");}
    }
    private void finishAutoError(String error) {
        try {JSONObject result=new JSONObject();result.put("error",error);returnAuto(result);}catch(Exception ignored){setResult(RESULT_CANCELED);finish();}
    }
    private boolean validCartUrl(String url) {
        try {Uri u=Uri.parse(url);return retailer(u)&&u.getPath()!=null&&u.getPath().matches("/(.*/)?(cart|carts|checkout)/?");}catch(Exception e){return false;}
    }
    private void rememberCheckout(JSONObject data) {
        JSONObject quote=data.optJSONObject("checkout");if(quote==null)return;
        if(checkoutQuotes.length()<40)checkoutQuotes.put(quote);
        String url=quote.optString("cart_url","");
        if(validCartUrl(url)) {checkoutUrl=url;getSharedPreferences("digikala-delivery",MODE_PRIVATE).edit().putString("cart-url",url).apply();}
    }
    private void onCartTimeout(){
        if(autoSearchUnavailable()||resultReturned)return;
        if(accountQuote)returnAccountCart(null,CART_UNVERIFIED);
        else if(cartReadStarted&&scanning){
            String current=RetailerSession.deliveryCoordinates(),mode=RetailerSession.deliveryMode();
            if(DeliveryChoice.validCoordinates(current)&&DeliveryChoice.validCoordinates(scanCoordinates)&&!DeliveryChoice.sameCoordinates(current,scanCoordinates)
                ||!mode.isEmpty()&&!mode.equals(scanMode)){finishAutoError("آدرس یا روش ارسال هنگام خواندن سبد تغییر کرد؛ دوباره جست‌وجو کنید.");return;}
            accountNotice=CART_UNVERIFIED;finishAuto();
        }
    }
    private void armCartTimeout(){
        cartDeadline=android.os.SystemClock.elapsedRealtime()+CART_TIMEOUT_MS;
        scanHandler.removeCallbacks(cartTimeout);scanHandler.postDelayed(cartTimeout,CART_TIMEOUT_MS);
    }
    private boolean cartExpired(){
        if(android.os.SystemClock.elapsedRealtime()<cartDeadline)return false;
        cartTimeout.run();return true;
    }
    private boolean onCartOrLogin(){
        String url=shop==null?null:shop.getUrl();if(url==null||!retailer(Uri.parse(url)))return false;
        String path=Uri.parse(url).getPath();
        return validCartUrl(url)||path!=null&&path.matches("/user/(login|register|confirm-phone)(/.*)?");
    }
    private boolean hasField(JSONObject fields,String key){return fields!=null&&fields.optJSONObject(key)!=null;}
    private void readAutomaticCart(){
        if(!scanning||resultReturned||autoSearchUnavailable()||cartExpired())return;
        if(!onCartOrLogin()){scanHandler.postDelayed(this::readAutomaticCart,700);return;}
        shop.evaluateJavascript(pageScript(),raw->{
            if(!scanning||shop==null||resultReturned||autoSearchUnavailable()||cartExpired())return;
            try {Object v=new JSONTokener(raw).nextValue();if(v instanceof JSONObject) {
                JSONObject data=(JSONObject)v,info=data.optJSONObject("account");
                if(info!=null&&"login_required".equals(info.optString("status"))){
                    if(JetAccount.enabled(this))JetAccount.save(this,"login_required");
                    accountNotice=CART_UNVERIFIED;finishAuto();return;
                }
                if(data.optBoolean("location_editing",false)||changedDelivery(data)||!scanLocation.equals(RetailerSession.deliveryLocation())||!scanMode.equals(RetailerSession.deliveryMode())){
                    finishAutoError("آدرس یا روش ارسال هنگام خواندن سبد تغییر کرد؛ دوباره جست‌وجو کنید.");return;
                }
                JSONObject q=data.optJSONObject("checkout"),fields=q==null?null:q.optJSONObject("fields");
                if(q!=null&&"cart".equals(q.optString("page_kind"))&&(hasField(fields,"delivery_fee")||hasField(fields,"total")||q.optJSONArray("notices")!=null&&q.optJSONArray("notices").length()>0)){
                    if(JetAccount.enabled(this))q.put("delivery_verified",info!=null&&DeliveryChoice.usableLabel(info.optString("location"))&&DeliveryChoice.label(info.optString("location")).equals(DeliveryChoice.label(scanLocation)));
                    checkoutQuotes.put(q);finishAuto();return;
                }
            }}catch(Exception ignored){}
            scanHandler.postDelayed(this::readAutomaticCart,700);
        });
    }
    private void finishAuto() {
        if(resultReturned||autoSearchUnavailable())return;
        if(JetAccount.enabled(this)&&checkoutUrl.isEmpty())checkoutUrl=HOME+"checkout/cart";
        if(!cartReadStarted&&!checkoutUrl.isEmpty()&&checkoutScript!=null&&shop!=null) {
            cartReadStarted=true;showProgress("checkout","جست‌وجوی اقلام تمام شد؛ اکنون مبلغ و پیام‌های سبد بررسی می‌شوند.");
            armCartTimeout();
            try{RetailerSession.navigate(shop,checkoutUrl);scanHandler.postDelayed(this::readAutomaticCart,900);}
            catch(Exception e){accountNotice=CART_UNVERIFIED;finishAuto();}
            return;
        }
        scanHandler.removeCallbacks(cartTimeout);
        try {JSONObject result=new JSONObject();result.put("source","digikala-automatic");result.put("location",scanLocation);result.put("coordinates",scanCoordinates);result.put("shipment_type",scanMode);result.put("captured_at",new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX",java.util.Locale.US).format(new java.util.Date()));result.put("items",autoResults);result.put("resources",searchResources==null?SearchBudget.read(this):searchResources);result.put("account_status",JetAccount.status(this));result.put("account_notice",accountNotice);result.put("checkout_quotes",checkoutQuotes);result.put("fee_checks",searchResources==null?new JSONArray():searchResources.optJSONArray("fee_checks"));returnAuto(result);}
        catch(Exception e){finishAutoError("آماده‌سازی نتیجه ناموفق بود.");}
    }
    private void completeAccount(){
        if(shop==null||accountScript==null||!retailer(Uri.parse(shop.getUrl()==null?"":shop.getUrl())))return;
        shop.evaluateJavascript("("+accountScript+")()",raw->{if(isFinishing())return;try{
            JSONObject info=new JSONObject(raw);String status=info.optString("status");
            if(status.equals("login_required")){this.status.setText(AppLanguage.text(this,"ورود هنوز کامل نشده است؛ ادامه را در صفحهٔ سوپرمارکت دیجی‌کالا انجام دهید."));return;}
            JetAccount.save(this,status.equals("signed_in")?"signed_in":"saved");CookieManager.getInstance().flush();
            setResult(RESULT_OK,new Intent().putExtra("account_data",JetAccount.json(this)));finish();
        }catch(Exception e){this.status.setText(AppLanguage.text(this,"بررسی نشست کامل نشد؛ دوباره تلاش کنید."));}});
    }
    private void returnAccountCart(JSONObject quote,String notice){if(resultReturned||isFinishing()||isDestroyed())return;resultReturned=true;scanHandler.removeCallbacksAndMessages(null);clearTaskTyping();try{
        JSONObject result=new JSONObject().put("account_status",JetAccount.status(this)).put("location",scanLocation).put("shipment_type",scanMode).put("coordinates",deliveryChoice.coordinates()).put("notice",notice);
        if(quote!=null)result.put("checkout",quote);
        setResult(RESULT_OK,new Intent().putExtra("account_data",result.toString()));finish();
    }catch(Exception e){setResult(RESULT_CANCELED);finish();}}
    private void captureAccountCart(){
        if(!accountQuote||resultReturned||isFinishing()||isDestroyed()||cartExpired()||accountReadPending)return;
        if(!JetAccount.enabled(this)){returnAccountCart(null,"ابتدا یک‌بار وارد حساب سوپرمارکت دیجی‌کالا شوید.");return;}
        if(accountScript==null||checkoutScript==null){returnAccountCart(null,CART_UNVERIFIED);return;}
        if(shop==null||shop.getUrl()==null||!retailer(Uri.parse(shop.getUrl()))){scanHandler.postDelayed(this::captureAccountCart,500);return;}
        accountReadPending=true;
        shop.evaluateJavascript("(()=>({account:("+accountScript+")(),checkout:"+checkoutScript+"}))()",raw->{accountReadPending=false;if(resultReturned||isFinishing()||isDestroyed()||cartExpired())return;try{
            JSONObject data=new JSONObject(raw),info=data.optJSONObject("account"),q=data.optJSONObject("checkout");
            if(info!=null&&info.optString("status").equals("login_required")){JetAccount.save(this,"login_required");returnAccountCart(null,"نشست سوپرمارکت دیجی‌کالا منقضی شده؛ دوباره وارد شوید.");return;}
            if(q!=null&&"cart".equals(q.optString("page_kind"))&&q.optJSONObject("fields")!=null&&hasField(q.optJSONObject("fields"),"total")){
                if(q.getJSONObject("fields").getJSONObject("total").optLong("value",-1)==0&&q.optJSONArray("cart_items")!=null&&q.optJSONArray("cart_items").length()==0){returnAccountCart(null,"سبد حساب خالی است.");return;}
                q.put("delivery_verified",info!=null&&DeliveryChoice.usableLabel(info.optString("location"))&&DeliveryChoice.label(info.optString("location")).equals(DeliveryChoice.label(scanLocation)));
                returnAccountCart(q,"");return;
            }
        }catch(Exception ignored){}scanHandler.postDelayed(()->captureAccountCart(),500);});
    }
    private void returnAuto(JSONObject result) {
        if(resultReturned||autoSearchUnavailable())return;resultReturned=true;
        scanning=false;if(searchPool!=null)searchPool.stop();scanHandler.removeCallbacksAndMessages(null);clearTaskTyping();
        try{result.put("requested_items",autoItems);}catch(org.json.JSONException ignored){}
        String json=result.toString();
        try{SearchResult.savePending(this,json);releaseInlineSearch();if(SearchForegroundService.isActive())SearchForegroundService.complete(this);if(isDestroyed()){if(shop!=null)RetailerSession.release(this,shop);shop=null;}else {setResult(RESULT_OK,new Intent().putExtra("auto_pending",true));finish();}}
        catch(Exception e){releaseInlineSearch();SearchForegroundService.stop(this);setResult(RESULT_CANCELED);finish();}
    }
    @Override public void onTrimMemory(int level){super.onTrimMemory(level);if(searchPool!=null&&SearchBudget.trimRequiresReduction(level))searchPool.conserveMemory();}
    @Override protected void onResume(){
        super.onResume();activityResumed=true;if(searchPool!=null)searchPool.setForeground(true);if(cartDeadline>0&&!resultReturned)cartExpired();
        if(inlineSearch&&!resultReturned){
            if(inlineEditRequested){inlineEditRequested=false;beginLocationChange();}
            else if(scanning||(!manualLocationChange&&DeliveryChoice.usableLabel(deliveryChoice.location())&&DeliveryChoice.validCoordinates(deliveryChoice.coordinates()))){
                inlineHandedOff=false;scanHandler.post(this::handoffInlineSearch);
            }
        }
    }
    @Override protected void onPause() {activityResumed=false;if(searchPool!=null)searchPool.setForeground(SearchForegroundService.isActive());super.onPause();CookieManager.getInstance().flush();}
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] grants) {
        super.onRequestPermissionsResult(code,permissions,grants);
        if(code==LOCATION_REQUEST && locationCallback!=null) {
            boolean allowed=checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;
            if(allowed) deliveryChoice.approveLocation();
            finishGeolocation(allowed);
        }
    }
    private void finishGeolocation(boolean allowed){
        GeolocationPermissions.Callback callback=locationCallback;String origin=locationOrigin;locationCallback=null;locationOrigin=null;
        if(geolocationDialog!=null){geolocationDialog.dismiss();geolocationDialog=null;}
        if(callback!=null)callback.invoke(origin,allowed,allowed);
    }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); }
    private void handleBack() { if(accountOnly||accountQuote){setResult(RESULT_CANCELED);finish();return;}if(officialLocationEditor&&shop!=null){closeOfficialMap();return;}if(automated()){if(scanning&&SearchForegroundService.isActive()){moveTaskToBack(true);return;}cancelSearch();return;}if(shop!=null && shop.canGoBack()) shop.goBack();else finish(); }
    private void cancelSearch(){releaseInlineSearch();scanning=false;resultReturned=true;SearchForegroundService.stop(this);if(searchPool!=null)searchPool.stop();scanHandler.removeCallbacksAndMessages(null);if(isDestroyed()){if(shop!=null)RetailerSession.release(this,shop);shop=null;return;}setResult(RESULT_CANCELED);finish();}
    @Override public void onBackPressed() {handleBack();}
    @Override protected void onDestroy() {
        boolean preserveSearch=scanning&&SearchForegroundService.isActive();
        clearTaskTyping();if(searchPool!=null&&!preserveSearch)searchPool.stop();
        ++locationEpoch;if(locationHandler!=null)locationHandler.remove();if(addressPicker!=null)addressPicker.dismiss();finishGeolocation(false);
        if(!preserveSearch){releaseInlineSearch();scanning=false;scanHandler.removeCallbacksAndMessages(null);if(shop!=null)RetailerSession.release(this,shop);}
        super.onDestroy();
    }
}
