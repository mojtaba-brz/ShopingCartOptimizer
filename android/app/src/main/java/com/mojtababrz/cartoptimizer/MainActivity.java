package com.mojtababrz.cartoptimizer;

import android.app.ActivityOptions;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.webkit.WebViewAssetLoader;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends BackNavigationActivity {
    private static final int IMPORT_JSON = 10, EXPORT_JSON = 11, LIVE_DIGIKALA = 12, AUTO_DIGIKALA = 13, CHECKOUT_DIGIKALA = 14, PREPARE_DELIVERY = 15;
    private static final int MAX_BYTES = 1_000_000, MAX_DIAGNOSTIC_BYTES = 10_000_000, REQUEST_NOTIFICATIONS = 18, REQUEST_OFFER_NOTIFICATIONS = 19;
    private static final String OPTIMIZATION_REPORT = "sabadchin-optimization-case.json";
    private boolean pendingDiagnosticExport, pendingSmartOffers;
    private static final String HOST = "appassets.androidplatform.net";
    private WebView webView;
    private FrameLayout plannerFrame;
    private String pendingExport,queuedAutoItems,queuedFeeCache;
    private boolean deliveringPendingSearchResult,inlineProgressSeen;
    private JSONObject lastInlinePreview;
    private final android.os.Handler pendingPollHandler=new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable pendingPoll=this::pollPendingSearch;
    private boolean preflightStarted, resumed, rendererLost, plannerReady;
    // All Activity lifecycle callbacks run on the main thread. Clear obsolete
    // grants once per process, not on every planner recreation/recovery.
    private static boolean webPrivacyInitialized;
    private String appliedAppearance;
    private final ExecutorService files = Executors.newSingleThreadExecutor();

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if(!webPrivacyInitialized){
            WebView.setWebContentsDebuggingEnabled(false);
            android.webkit.GeolocationPermissions.getInstance().clearAll();
            webPrivacyInitialized=true;
        }
        refreshPlannerAppearance();
        RetailerSession.initialize(this);
        preflightStarted=savedInstanceState!=null&&savedInstanceState.getBoolean("delivery-preflight-started",false);
        files.execute(() -> {
            SearchResult.cleanup(MainActivity.this);
            for (String name : new String[]{"qwen2.5-1.5b-int8.litertlm", "qwen3-1.7b-int4.litertlm", "qwen3-0.6b-mixed-int4.litertlm", "offline-model.download"}) {
                java.io.File obsolete = new java.io.File(getFilesDir(), name);
                if (obsolete.exists() && !obsolete.delete() && obsolete.exists())
                    android.util.Log.w("MainActivity", "Could not remove obsolete model: " + name);
            }
        });
        // A recreated activity has no unreviewed payload to restore.
        if(savedInstanceState==null){acceptSharedList(getIntent());acceptSmartOffers(getIntent());}
        createPlanner();
    }

    // Retired share target: ignore and strip any explicit legacy SEND intent.
    private void acceptSharedList(Intent intent){
        if(intent==null||!Intent.ACTION_SEND.equals(intent.getAction()))return;
        setIntent(intent.cloneFilter().setDataAndType(null,intent.getType()).setFlags(0));
        preflightStarted=true;
    }
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);acceptSharedList(intent);acceptSmartOffers(intent);}
    private void acceptSmartOffers(Intent intent){
        if(intent==null||!SmartOfferNotifications.ACTION_OPEN.equals(intent.getAction()))return;
        pendingSmartOffers=true;openSmartOffers();
    }
    private void openSmartOffers(){
        if(!pendingSmartOffers||!plannerReady||webView==null||isDestroyed())return;
        pendingSmartOffers=false;
        webView.evaluateJavascript("window.CartwiseSmartWatch?.open()",null);
    }

    // The packaged UI echoes its saved settings during every WebView startup.
    // Avoid reapplying the Activity theme and layout for unchanged settings.
    private void refreshPlannerAppearance() {
        if (isFinishing() || isDestroyed()) return;
        String next = AppAppearance.theme(this) + "|" + AppAppearance.font(this)
            + "|" + AppAppearance.night(this) + "|" + AppLanguage.get(this);
        if (next.equals(appliedAppearance)) return;
        AppAppearance.apply(this);
        AppLanguage.apply(this);
        if (plannerFrame != null) plannerFrame.setLayoutDirection(AppLanguage.direction(this));
        appliedAppearance = next;
    }

    // JavaScript is required by the packaged planner; CSP, the asset loader and
    // navigation restrictions isolate it from retailer pages and external frames.
    @android.annotation.SuppressLint("SetJavaScriptEnabled")
    private void createPlanner() {
        plannerReady=false;
        if(plannerFrame!=null)DigikalaActivity.detachInlineContent(plannerFrame);
        FrameLayout frame = new FrameLayout(this);plannerFrame=frame;frame.setLayoutDirection(AppLanguage.direction(this));
        frame.setBackgroundColor(AppAppearance.paper(this));
        webView = new WebView(this);webView.setBackgroundColor(getColor(R.color.sabadchin_logo_background));
        frame.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        DigikalaActivity.attachInlineContent(frame);
        if (Build.VERSION.SDK_INT >= 35) {
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
            frame.requestApplyInsets();
        }
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // File-URL cross-origin access defaults to false for target SDK >= 17.
        // Never load file:// pages; packaged assets use HTTPS via WebViewAssetLoader.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        webView.addJavascriptInterface(new Bridge(), "CartwiseAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view,String url){
                if(view!=webView||!trusted(Uri.parse(url))||isFinishing()||isDestroyed())return;
                plannerReady=true;lastInlinePreview=null;openSmartOffers();
                boolean recovering=rendererLost;rendererLost=false;
                pollPendingSearch();
                // Do not automatically restart the calculation that may have
                // killed the renderer. Restore a fresh incumbent, or offer
                // incremental reuse, only when no live handoff takes precedence.
                if(recovering&&!searchInProgress()&&!SearchResult.hasPending(MainActivity.this)&&!deliveringPendingSearchResult)
                    view.evaluateJavascript("window.CartwiseRecoverPlanner?.()",null);
                schedulePreflight();
            }
            @Override public boolean onRenderProcessGone(WebView view,android.webkit.RenderProcessGoneDetail detail) {
                if(view!=webView)return true;
                android.util.Log.w("PlannerRenderer",detail==null?"Renderer exit (test callback)":"Renderer exited; didCrash="+detail.didCrash()+", priority="+detail.rendererPriorityAtExit());
                webView=null;plannerReady=false;rendererLost=true;deliveringPendingSearchResult=false;
                // A terminated renderer cannot be reused. Do not call methods on it other than destroy.
                if(view.getParent() instanceof android.view.ViewGroup)
                    ((android.view.ViewGroup)view.getParent()).removeView(view);
                view.destroy();
                new android.os.Handler(android.os.Looper.getMainLooper()).post(MainActivity.this::recoverPlanner);
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if(trusted(uri)&&"/assets/product-image".equals(uri.getPath())&&"GET".equals(request.getMethod()))return ProductImages.read(uri.getQueryParameter("u"));
                if (!request.isForMainFrame() && "GET".equals(request.getMethod()) && "https://api.github.com/repos/mojtaba-brz/ShopingCartOptimizer/releases?per_page=10".equals(uri.toString())) return null;
                WebResourceResponse response = trusted(uri) ? loader.shouldInterceptRequest(uri) : null;
                if (response != null) return response;
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", null,
                    new ByteArrayInputStream("Only packaged app resources are allowed".getBytes(StandardCharsets.UTF_8)));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame()) return true;
                if (trusted(uri)) return false;
                if ("https".equals(uri.getScheme())) openBrowser(uri);
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(android.webkit.PermissionRequest request){request.deny();}
            @Override public void onGeolocationPermissionsShowPrompt(String origin,android.webkit.GeolocationPermissions.Callback callback){callback.invoke(origin,false,false);}
            @Override public boolean onJsConfirm(WebView view, String url, String text, JsResult result) {
                AppAppearance.dialogButtons(new AlertDialog.Builder(MainActivity.this).setMessage(text)
                    .setPositiveButton(AppLanguage.text(MainActivity.this,"ادامه"), (d, w) -> result.confirm())
                    .setNegativeButton(AppLanguage.text(MainActivity.this,"انصراف"), (d, w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel()).show());
                return true;
            }
        });
        webView.loadUrl("https://" + HOST + "/assets/index.html");
    }

    // On startup the local, user-confirmed address is sufficient. Do not
    // show the retailer verification screen unless a search actually needs it.
    static Intent initialAddressIntent(android.content.Context context){
        if(new DeliveryChoice(context).hasConfiguredAddress())return null;
        return new Intent(context,DigikalaActivity.class).putExtra("app_picker",true);
    }
    private void schedulePreflight() {
        if(!resumed||!plannerReady||preflightStarted||webView==null||isFinishing()||isDestroyed()||searchInProgress()||SearchResult.hasPending(this)||deliveringPendingSearchResult||getIntent().getBooleanExtra("skip_delivery_preflight",false))return;
        preflightStarted=true;
        Intent picker=initialAddressIntent(this);
        if(picker!=null)launchForResult(picker,PREPARE_DELIVERY);
    }

    private void recoverPlanner() {
        if(!resumed||!rendererLost||webView!=null||isFinishing()||isDestroyed())return;
        createPlanner();
        toast(AppLanguage.text(this,"مرورگر برنامه دوباره راه‌اندازی شد. نتایج معتبر ذخیره‌شده را می‌توانید بازیابی کنید."));
    }
    @Override protected void onStart(){super.onStart();SmartWatchJobService.interactiveStart(this);}
    @Override protected void onStop(){SmartWatchJobService.interactiveStop(this);super.onStop();}
    @Override protected void onResume() {
        super.onResume();resumed=true;
        recoverPlanner();
        if(webView!=null)webView.onResume();
        pollPendingSearch();
        if(webView!=null)webView.evaluateJavascript("window.CartwiseSmartWatch?.refreshView()",null);
        schedulePreflight();
    }
    @Override protected void onPause() {
        resumed=false;pendingPollHandler.removeCallbacks(pendingPoll);
        if(webView!=null)webView.onPause();
        super.onPause();
    }

    private boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
            && uri.getPort() == -1 && uri.getUserInfo() == null && uri.getPath() != null && uri.getPath().startsWith("/assets/");
    }
    private void openBrowser(Uri uri) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
        catch (ActivityNotFoundException error) { toast(AppLanguage.text(MainActivity.this,"برای بازکردن پیوندها یک مرورگر نصب کنید.")); }
    }
    private void toast(String text) { runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_LONG).show()); }

    @SuppressWarnings("deprecation") // Installer API required on Android 8–10.
    private String installerPackage() {
        if (Build.VERSION.SDK_INT < 30) return getPackageManager().getInstallerPackageName(getPackageName());
        try { return getPackageManager().getInstallSourceInfo(getPackageName()).getInstallingPackageName(); }
        catch (android.content.pm.PackageManager.NameNotFoundException e) { return null; }
    }

    // Report export feedback goes to the live planner, never into the report.
    private void diagnosticExportStatus(String phase){
        runOnUiThread(()->{
            if(webView!=null&&!rendererLost&&!isDestroyed())
                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('cartwise:diagnostic-export',{detail:{phase:"+JSONObject.quote(phase)+"}}));",null);
        });
    }

    // Called by JavaScript, not by Java; names are part of the web/native contract.
    @SuppressWarnings("unused")
    private final class Bridge {
        // Binder transports clipboard text across processes. Keep individual
        // parts comfortably below the transaction limit, including UTF-16.
        @JavascriptInterface public boolean copyOptimizationReport(String text) {
            if(text==null||text.isEmpty()||text.length()>200000)return false;
            try {
                android.content.ClipboardManager clipboard=getSystemService(android.content.ClipboardManager.class);
                if(clipboard==null)return false;
                android.content.ClipData clip=android.content.ClipData.newPlainText("Optimization report",text);
                android.os.PersistableBundle extras=new android.os.PersistableBundle();
                extras.putBoolean("android.content.extra.IS_SENSITIVE",true);
                clip.getDescription().setExtras(extras);
                clipboard.setPrimaryClip(clip);
                return true;
            } catch(RuntimeException e){return false;}
        }
        @JavascriptInterface public boolean copyProductName(String title) {
            if(title==null||title.trim().isEmpty()||title.length()>300)return false;
            try {
                android.content.ClipboardManager clipboard=getSystemService(android.content.ClipboardManager.class);
                if(clipboard==null)return false;
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Product name",title));
                return true;
            } catch(RuntimeException e){return false;}
        }
        @JavascriptInterface public String updateSource() {
            String source=installerPackage();
            return "com.android.vending".equals(source)?"play":"com.farsitel.bazaar".equals(source)?"bazaar":"direct";
        }
        @JavascriptInterface public String savedLanguage(){return AppLanguage.get(MainActivity.this);}
        @JavascriptInterface public String savedFont(){return AppAppearance.font(MainActivity.this);}
        // Startup echoes these settings. Avoid disk writes and UI queue work for
        // identical stored values, while preserving explicit vs system preferences.
        private void saveAppearanceString(String key,String value){
            android.content.SharedPreferences prefs=getSharedPreferences("cartwise-preferences",MODE_PRIVATE);
            if(value.equals(prefs.getString(key,null)))return;
            prefs.edit().putString(key,value).apply();
            runOnUiThread(MainActivity.this::refreshPlannerAppearance);
        }
        @JavascriptInterface public void setFont(String font){
            if(!AppAppearance.validFont(font))return;
            saveAppearanceString("font",font);
        }
        @JavascriptInterface public boolean systemNightMode(){return AppAppearance.systemNight(MainActivity.this);}
        @JavascriptInterface public void setNightModePreference(String preference){
            if(!"system".equals(preference)&&!"true".equals(preference)&&!"false".equals(preference))return;
            android.content.SharedPreferences prefs=getSharedPreferences("cartwise-preferences",MODE_PRIVATE);
            if("system".equals(preference)){
                if(!prefs.contains("night"))return;
                prefs.edit().remove("night").apply();
            }else{
                boolean night="true".equals(preference);
                if(prefs.contains("night")&&prefs.getBoolean("night",false)==night)return;
                prefs.edit().putBoolean("night",night).apply();
            }
            runOnUiThread(MainActivity.this::refreshPlannerAppearance);
        }
        @JavascriptInterface public void setNightMode(boolean night){setNightModePreference(Boolean.toString(night));}
        @JavascriptInterface public void setLanguage(String language){if(AppLanguage.valid(language))saveAppearanceString("language",language);}
        @JavascriptInterface public void setAppearance(String theme) {
            if(AppAppearance.supported(theme))saveAppearanceString("theme",theme);
        }
        @JavascriptInterface public String readSmartWatches(){return SmartWatchState.read(MainActivity.this);}
        @JavascriptInterface public boolean saveSmartWatches(String expected,String next){
            boolean saved=SmartWatchState.compareAndSet(MainActivity.this,expected,next);
            if(saved)SmartWatchJobService.requestSchedule(MainActivity.this);
            return saved;
        }
        @JavascriptInterface public boolean smartWatchNotificationsOptIn(){return SmartWatchState.notifications(MainActivity.this);}
        @JavascriptInterface public void setSmartWatchNotificationsOptIn(boolean enabled){
            SmartWatchState.notifications(MainActivity.this,enabled);
            if(!enabled)SmartOfferNotifications.cancel(MainActivity.this);
        }
        @JavascriptInterface public boolean offerNotificationsEnabled(){return SmartOfferNotifications.enabled(MainActivity.this);}
        @JavascriptInterface public void requestOfferNotifications(){runOnUiThread(()->{
            if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
                MainActivity.this.requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},REQUEST_OFFER_NOTIFICATIONS);
            else if(webView!=null)webView.evaluateJavascript("window.CartwiseSmartWatch?.refreshNotifications()",null);
        });}
        @JavascriptInterface public boolean postSmartOfferNotification(){return SmartOfferNotifications.post(MainActivity.this);}
        @JavascriptInterface public void cancelSmartOfferNotification(){SmartOfferNotifications.cancel(MainActivity.this);}
        @JavascriptInterface public void cancelAutomaticSearch(){runOnUiThread(DigikalaActivity::cancelInlineSearch);}
        @JavascriptInterface public void editAutomaticSearchAddress(){runOnUiThread(()->DigikalaActivity.editInlineAddress(MainActivity.this));}
        @JavascriptInterface public String savedShoppingHistory(){return new ShoppingHistory(MainActivity.this).read();}
        @JavascriptInterface public boolean saveShoppingHistory(String raw){return new ShoppingHistory(MainActivity.this).write(raw);}
        @JavascriptInterface public String savedDelivery() {
            try {DeliveryChoice c=new DeliveryChoice(MainActivity.this);return new JSONObject().put("location",c.location()).put("coordinates",c.coordinates()).put("shipment_type",c.mode()).put("updated_at",c.updatedAt()).toString();}catch(Exception e){return "{}";}
        }
        @JavascriptInterface public void chooseDelivery(){runOnUiThread(()->{if(!preventRetailerConflict())launchForResult(new Intent(MainActivity.this,DigikalaActivity.class).putExtra("app_picker",true),LIVE_DIGIKALA);});}
        @JavascriptInterface public void chooseSavedDelivery(String label,String coordinates){
            if(!DeliveryChoice.usableLabel(label)||!DeliveryChoice.validCoordinates(coordinates))return;
            runOnUiThread(()->{if(!preventRetailerConflict())launchForResult(new Intent(MainActivity.this,DigikalaActivity.class).putExtra("app_picker",true).putExtra("saved_address_label",DeliveryChoice.label(label)).putExtra("saved_address_point",coordinates),LIVE_DIGIKALA);});
        }
        @JavascriptInterface public void readCheckout() {
            runOnUiThread(()->{if(!preventRetailerConflict())launchForResult(new Intent(MainActivity.this,DigikalaActivity.class).putExtra("checkout_only",true),CHECKOUT_DIGIKALA);});
        }
        @JavascriptInterface public void clearPrivateData() {
            runOnUiThread(()->{if(preventRetailerConflict())return;AppAppearance.dialogButtons(new AlertDialog.Builder(MainActivity.this).setTitle(AppLanguage.text(MainActivity.this,"پاک‌کردن اطلاعات این گوشی"))
                .setMessage(AppLanguage.text(MainActivity.this,"لیست خرید، آدرس ذخیره‌شده، تنظیمات و نشست سوپرمارکت دیجی‌کالا از این برنامه پاک شوند؟ فایل‌های پشتیبان شما حذف نمی‌شوند."))
                .setPositiveButton(AppLanguage.text(MainActivity.this,"پاک شود"),(dialog,which)->{
                    SmartWatchJobService.clear(MainActivity.this);SmartOfferNotifications.cancel(MainActivity.this);android.webkit.GeolocationPermissions.getInstance().clearAll();ProductImages.clear();if(webView!=null)webView.clearCache(true);
                    SearchResult.clear(MainActivity.this);new ShoppingHistory(MainActivity.this).clear();getSharedPreferences("cartwise-preferences",MODE_PRIVATE).edit().clear().apply();
                    RetailerSession.discard();getSharedPreferences("jet-account",MODE_PRIVATE).edit().clear().apply();new DeliveryChoice(MainActivity.this).clear();
                    android.webkit.CookieManager.getInstance().removeAllCookies(ok->{android.webkit.WebStorage.getInstance().deleteAllData();if(webView!=null&&!isDestroyed())webView.evaluateJavascript("localStorage.clear();location.reload()",null);});
                }).setNegativeButton(AppLanguage.text(MainActivity.this,"انصراف"),null).show());});
        }
        @JavascriptInterface public void openDigikala(String itemId, String query, boolean locationOnly) {
            if (itemId == null || itemId.length() > 100 || query == null || query.length() > 300) return;
            runOnUiThread(() -> {if(!preventRetailerConflict())launchForResult(new Intent(MainActivity.this, DigikalaActivity.class)
                .putExtra("item_id",itemId).putExtra("query",query).putExtra("location_only",locationOnly), LIVE_DIGIKALA);});
        }

        @JavascriptInterface public void findAutomaticallyWithFees(String items,String cache) {
            if(items==null||items.getBytes(StandardCharsets.UTF_8).length>20000||cache==null||cache.length()>64000)return;
            try{new JSONObject(cache);}catch(Exception e){return;}
            runOnUiThread(()->launchAutomaticSearch(items,cache));
        }
        @JavascriptInterface public void findAutomatically(String items) {
            if(items==null || items.getBytes(StandardCharsets.UTF_8).length>20000) return;
            runOnUiThread(() -> launchAutomaticSearch(items,null));
        }
        @JavascriptInterface public void pickSnapshot() {
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("application/json")
                    .addCategory(Intent.CATEGORY_OPENABLE);
                try { launchForResult(intent, IMPORT_JSON); }
                catch (ActivityNotFoundException error) { toast(AppLanguage.text(MainActivity.this,"انتخاب‌گر فایل در دسترس نیست.")); }
            });
        }
        @JavascriptInterface public boolean saveJSON(String name, String content) {
            final boolean diagnostic = OPTIMIZATION_REPORT.equals(name);
            final int limit = diagnostic ? MAX_DIAGNOSTIC_BYTES : MAX_BYTES;
            if (content == null || content.length() > limit || content.getBytes(StandardCharsets.UTF_8).length > limit) {
                toast(AppLanguage.text(MainActivity.this,diagnostic?"حجم گزارش بهینه‌سازی بیش از ده مگابایت است.":"حجم پشتیبان بیش از یک مگابایت است.")); if(diagnostic)diagnosticExportStatus("too_large");return false;
            }
            final String filename = diagnostic || "cartoptimizer-plan.json".equals(name) ? name : "cartoptimizer-snapshot.json";
            runOnUiThread(() -> {
                if(pendingExport!=null){toast(AppLanguage.text(MainActivity.this,"ابتدا ذخیره فایل قبلی را تکمیل کنید."));if(diagnostic)diagnosticExportStatus("busy");return;}
                pendingExport = content;pendingDiagnosticExport=diagnostic;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
                    .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, filename);
                try { launchForResult(intent, EXPORT_JSON);if(diagnostic)diagnosticExportStatus("picker"); }
                catch (RuntimeException error) { pendingExport = null; pendingDiagnosticExport=false; toast(AppLanguage.text(MainActivity.this,"انتخاب‌گر فایل در دسترس نیست."));if(diagnostic)diagnosticExportStatus("failed"); }
            });
            return true;
        }
    }

    // Retain request codes: inline search reorders existing activities and may
    // receive an intermediate cancelled result before the worker finishes.
    private void launchForResult(Intent intent, int requestCode) {
        launchForResult(intent, requestCode, null);
    }
    @SuppressWarnings("deprecation")
    private void launchForResult(Intent intent, int requestCode, Bundle options) {
        super.startActivityForResult(intent, requestCode, options);
    }
    @SuppressWarnings("deprecation")
    private void requestNotificationPermission() {
        super.requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
    }

    private boolean searchInProgress(){return DigikalaActivity.inlineSearchActive()||SearchForegroundService.isActive();}
    private boolean preventRetailerConflict(){if(!searchInProgress()&&!SearchResult.hasPending(this)&&!deliveringPendingSearchResult)return false;toast(AppLanguage.text(this,"ابتدا عملیات جاری را متوقف کنید یا منتظر پایان آن بمانید."));return true;}
    private void rejectAutomaticSearch(String message){
        if(webView!=null)webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{error:"+JSONObject.quote(message)+"}}));",null);
    }
    private void launchAutomaticSearch(String items,String cache) {
        if(searchInProgress()){rejectAutomaticSearch("جست‌وجوی قبلی هنوز در پس‌زمینه ادامه دارد؛ پس از پایان آن دوباره تلاش کنید.");return;}
        if(SearchResult.hasPending(this)||deliveringPendingSearchResult){rejectAutomaticSearch("نتیجهٔ جست‌وجوی قبلی در حال آماده‌سازی است.");pollPendingSearch();return;}
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED
            &&!getSharedPreferences("cartwise-preferences",MODE_PRIVATE).getBoolean("search-notification-prompted",false)) {
            queuedAutoItems=items;queuedFeeCache=cache;
            getSharedPreferences("cartwise-preferences",MODE_PRIVATE).edit().putBoolean("search-notification-prompted",true).apply();
            requestNotificationPermission();
            return;
        }
        Intent intent=new Intent(this,DigikalaActivity.class).putExtra("automatic_items",items).putExtra("inline_search",true);
        if(cache!=null)intent.putExtra("fee_cache",cache);
        // A worker is only considered seen after its first real status; the
        // initial Activity transition is not evidence that a search was cancelled.
        inlineProgressSeen=false;lastInlinePreview=null;
        launchForResult(intent,AUTO_DIGIKALA,ActivityOptions.makeCustomAnimation(this,0,0).toBundle());
    }
    @SuppressWarnings("deprecation") // Keep the existing request-code permission flow.
    @Override public void onRequestPermissionsResult(int requestCode,@NonNull String[] permissions,@NonNull int[] grants) {
        super.onRequestPermissionsResult(requestCode,permissions,grants);
        if(requestCode==REQUEST_OFFER_NOTIFICATIONS){if(webView!=null)webView.evaluateJavascript("window.CartwiseSmartWatch?.refreshNotifications()",null);return;}
        if(requestCode!=REQUEST_NOTIFICATIONS)return;
        String items=queuedAutoItems,cache=queuedFeeCache;queuedAutoItems=null;queuedFeeCache=null;
        if(items!=null) {
            if(grants.length==0||grants[0]!=android.content.pm.PackageManager.PERMISSION_GRANTED)
                toast(AppLanguage.text(this,"اعلان جست‌وجو غیرفعال است؛ برای دیدن وضعیت، اجازهٔ اعلان را فعال کنید."));
            launchAutomaticSearch(items,cache);
        }
    }
    private void pollPendingSearch(){
        pendingPollHandler.removeCallbacks(pendingPoll);
        if(!resumed||isDestroyed())return;
        DigikalaActivity.attachInlineContent(plannerFrame);
        JSONObject status=DigikalaActivity.inlineSearchStatus();
        if(status!=null&&plannerReady&&webView!=null){
            inlineProgressSeen=true;
            JSONObject preview=status.optJSONObject("partial");if(preview==lastInlinePreview)status.remove("partial");else lastInlinePreview=preview;
            webView.evaluateJavascript("window.CartwiseSearchProgress?.nativeStatus("+status+")",null);
        }else if(status==null&&inlineProgressSeen&&plannerReady&&webView!=null&&!searchInProgress()){
            inlineProgressSeen=false;lastInlinePreview=null;
            if(!SearchResult.hasPending(this)&&!deliveringPendingSearchResult)
                webView.evaluateJavascript("window.dispatchEvent(new Event('cartwise:auto-cancelled'));",null);
        }
        deliverPendingSearchResult();
        if(searchInProgress()||SearchResult.hasPending(this)||deliveringPendingSearchResult)
            pendingPollHandler.postDelayed(pendingPoll,500);
    }
    private void deliverPendingSearchResult() {
        final WebView target=webView;
        if(!resumed||!plannerReady||target==null||deliveringPendingSearchResult||!SearchResult.hasPending(this)||isDestroyed())return;
        deliveringPendingSearchResult=true;
        try {
            files.execute(()->{
                String json=null;try{json=SearchResult.peekPending(MainActivity.this);}catch(Exception ignored){}
                final String payload=json;
                runOnUiThread(()->{
                    if(payload==null||target!=webView||!plannerReady||!resumed||isDestroyed()){
                        deliveringPendingSearchResult=false;return;
                    }
                    // Do not remove the file until the current planner has actually accepted it.
                    target.evaluateJavascript("typeof window.CartwiseAcceptSearchResult==='function' && window.CartwiseAcceptSearchResult("+JSONObject.quote(payload)+")",accepted->{
                        if(!"true".equals(accepted)){deliveringPendingSearchResult=false;return;}
                        try{files.execute(()->{
                            try{SearchResult.acknowledgePending(MainActivity.this,payload);}catch(Exception ignored){}
                            runOnUiThread(()->deliveringPendingSearchResult=false);
                        });}catch(RuntimeException ignored){deliveringPendingSearchResult=false;}
                    });
                });
            });
        } catch(RuntimeException error) {deliveringPendingSearchResult=false;}
    }

    @SuppressWarnings("deprecation") // Existing request-code routing and inline activity handoff.
    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        // An in-flight job belongs to the old JS document; never send it to a replacement planner.
        if(requestCode!=EXPORT_JSON&&(webView==null||rendererLost||isDestroyed()))return;
        if (requestCode == AUTO_DIGIKALA) {
            // Reordering the retailer Activity can deliver a cancelled Activity
            // result before the actual search ends. Its live worker is authoritative.
            if(DigikalaActivity.inlineSearchActive()){pollPendingSearch();return;}
            inlineProgressSeen=false;
            if(SearchResult.hasPending(this)||deliveringPendingSearchResult){pollPendingSearch();return;}
            if(resultCode==RESULT_OK&&data!=null&&data.getBooleanExtra("auto_pending",false))deliverPendingSearchResult();
            else if(resultCode==RESULT_OK&&data!=null){
                final WebView target=webView;
                files.execute(()->{
                    try{String json=SearchResult.read(MainActivity.this,data);runOnUiThread(()->{if(!isFinishing()&&!isDestroyed()&&webView==target)target.evaluateJavascript("window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:"+JSONObject.quote(json)+"}));",null);});}
                    catch(Exception e){runOnUiThread(()->{if(webView==target&&!isDestroyed())target.evaluateJavascript("window.dispatchEvent(new Event('cartwise:auto-cancelled'));",null);});}
                });
            } else if(webView!=null)webView.evaluateJavascript("window.dispatchEvent(new Event('cartwise:auto-cancelled'));",null);
            return;
        }
        if(requestCode==CHECKOUT_DIGIKALA) {
            if(resultCode==RESULT_OK&&data!=null){String json=data.getStringExtra("live_data");if(json!=null&&json.getBytes(StandardCharsets.UTF_8).length<=500000)
                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('cartwise:checkout',{detail:"+JSONObject.quote(json)+"}));",null);}
            return;
        }
        if (requestCode == LIVE_DIGIKALA || requestCode == PREPARE_DELIVERY) {
            if (resultCode == RESULT_OK && data != null) {
                String json = data.getStringExtra("live_data");
                if (json != null && json.getBytes(StandardCharsets.UTF_8).length <= 500_000)
                    webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('cartwise:live',{detail:" + JSONObject.quote(json) + "}));", null);
            }
            return;
        }
        if (resultCode != RESULT_OK || data == null || data.getData() == null) { if(requestCode==EXPORT_JSON){if(pendingDiagnosticExport)diagnosticExportStatus("cancelled");pendingExport = null;pendingDiagnosticExport=false;} return; }
        Uri uri = data.getData();
        if (requestCode == EXPORT_JSON) {
            String content = pendingExport; pendingExport = null;
            final boolean diagnostic=pendingDiagnosticExport;pendingDiagnosticExport=false;
            if (content == null) { toast(AppLanguage.text(MainActivity.this,"لطفاً دوباره فایل را ذخیره کنید."));diagnosticExportStatus("failed");return; }
            files.execute(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IllegalStateException();
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                } catch (Exception error) {
                    toast(AppLanguage.text(MainActivity.this,diagnostic?"ذخیره گزارش انجام نشد؛ پوشه دیگری را انتخاب کنید.":"ذخیره پشتیبان انجام نشد؛ پوشه دیگری را انتخاب کنید."));if(diagnostic)diagnosticExportStatus("failed");return;
                }
                toast(AppLanguage.text(MainActivity.this,diagnostic?"گزارش بهینه‌سازی ذخیره شد.":"فایل پشتیبان ذخیره شد."));if(diagnostic)diagnosticExportStatus("saved");
            });
        } else if (requestCode == IMPORT_JSON) {
            files.execute(() -> {
                try (InputStream input = getContentResolver().openInputStream(uri); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    if (input == null) throw new IllegalStateException();
                    byte[] buffer = new byte[8192]; int count;
                    while ((count = input.read(buffer)) != -1) {
                        if (out.size() + count > MAX_BYTES) throw new IllegalArgumentException();
                        out.write(buffer, 0, count);
                    }
                    String json = new String(out.toByteArray(), StandardCharsets.UTF_8);
                    String script = "window.dispatchEvent(new CustomEvent('cartwise:import',{detail:" + JSONObject.quote(json) + "}));";
                    runOnUiThread(() -> { if (!isFinishing() && !isDestroyed() && webView!=null) webView.evaluateJavascript(script, null); });
                } catch (Exception error) { toast(AppLanguage.text(MainActivity.this,"فایل خوانده نشد؛ یک فایل پشتیبان کوچک‌تر از یک مگابایت انتخاب کنید.")); }
            });
        }
    }
    @Override protected void onSaveInstanceState(@NonNull Bundle out){out.putBoolean("delivery-preflight-started",preflightStarted);super.onSaveInstanceState(out);}
    @Override protected void handleBack() {
        final WebView target=webView;
        if(target==null){recoverPlanner();return;}
        // Close a modal or return to the shopping list in one renderer round trip.
        // An unavailable/not-yet-ready document is not a request to exit.
        target.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d){d.close();return 'handled';}const tab=document.querySelector('.nav.active')?.dataset.tab;if(!tab)return 'unavailable';if(tab!=='list'){const list=document.querySelector('[data-tab=list]');if(list)list.click();return 'handled';}return 'list'})()", value -> {
            if(target!=webView||isFinishing()||isDestroyed()||!resumed)return;
            if(!"\"list\"".equals(value))return;
            if(searchInProgress())moveTaskToBack(true);
            else AppAppearance.dialogButtons(new AlertDialog.Builder(this).setMessage(AppLanguage.text(MainActivity.this,"از سبدچین خارج می‌شوید؟ لیست خرید روی این گوشی ذخیره می‌ماند."))
                .setPositiveButton(AppLanguage.text(MainActivity.this,"خروج"), (d, w) -> finish()).setNegativeButton(AppLanguage.text(MainActivity.this,"ماندن"), null).show());
        });
    }
    @Override protected void onDestroy() {
        resumed=false;plannerReady=false;pendingPollHandler.removeCallbacksAndMessages(null);
        if(plannerFrame!=null)DigikalaActivity.detachInlineContent(plannerFrame);
        plannerFrame=null;
        files.shutdown();
        if (webView != null) {
            // WebView.destroy requires removal from the view system first.
            if(webView.getParent() instanceof android.view.ViewGroup)
                ((android.view.ViewGroup)webView.getParent()).removeView(webView);
            webView.stopLoading();webView.removeJavascriptInterface("CartwiseAndroid");webView.destroy();webView=null;
        }
        super.onDestroy();
    }
}
