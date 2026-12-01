package com.mojtababrz.cartoptimizer;

import android.app.Activity;
import android.content.Context;
import android.content.MutableContextWrapper;
import android.net.Uri;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.ViewGroup;
import java.lang.ref.WeakReference;
import java.util.Map;

/** One retailer tab per application process. Never contains the planner bridge. */
final class RetailerSession {
    private static WebView tab;
    private static MutableContextWrapper context;
    private static WeakReference<Activity> owner=new WeakReference<>(null);
    private static volatile String observedMode="";
    private static int navigationId;
    private static volatile String confirmedLocation="", confirmedMode="", catalogLocation="",confirmedCoordinates="";

    private static volatile DeliveryChoice savedChoice;
    private static volatile boolean editingLocation;
    private static String navigationScript;
    static void initialize(Context app) {savedChoice=new DeliveryChoice(app.getApplicationContext());
        if(navigationScript==null)try(java.io.InputStream in=app.getAssets().open("jet-navigation.js")){
            java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1)out.write(b,0,n);navigationScript=out.toString("UTF-8");
        }catch(Exception ignored){}
    }
    static void confirmDelivery(String location,String mode) {
        if(!DeliveryChoice.label(location).isEmpty() && mode(mode)) {
            confirmedCoordinates="";confirmedLocation=DeliveryChoice.label(location);confirmedMode=mode;observedMode=mode;editingLocation=false;
            if(savedChoice!=null){savedChoice.remember(confirmedLocation,mode);savedChoice.rememberCoordinates(catalogLocation);}
        }
    }
    static void confirmJetDelivery(String location,String point){
        if(!DeliveryChoice.usableLabel(location))return;
        confirmedLocation=DeliveryChoice.label(location);confirmedMode="on_demand";observedMode="on_demand";editingLocation=false;
        confirmedCoordinates=DeliveryChoice.validCoordinates(point)?point:"";
        if(savedChoice!=null)savedChoice.rememberJet(confirmedLocation,confirmedCoordinates);
    }
    static String deliveryCoordinates(){return confirmedCoordinates;}
    static String deliveryLocation() {return confirmedLocation;}
    static String deliveryMode() {return mode(observedMode)?observedMode:confirmedMode;}
    static void changingLocation() {editingLocation=true;confirmedLocation="";confirmedMode="";confirmedCoordinates="";catalogLocation="";observedMode="";}
    static void noticeNavigation(Uri uri) {
        String path=uri.getPath(), modal=uri.getQueryParameter("MID");
        if((path!=null && path.contains("/user/add-address")) || (modal!=null && (modal.contains("address")||modal.contains("location")))) changingLocation();
    }


    static WebView acquire(Activity activity) {
        initialize(activity);
        if(tab==null) {
            context=new MutableContextWrapper(activity.getApplicationContext());
            tab=new WebView(context);
        }
        navigationId++;
        if(tab.getParent() instanceof ViewGroup) ((ViewGroup)tab.getParent()).removeView(tab);
        context.setBaseContext(activity);
        owner=new WeakReference<>(activity);
        tab.setImportantForAccessibility(android.view.View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        tab.onResume();
        return tab;
    }
    static void observe(WebResourceRequest request) {
        Uri uri=request.getUrl();String path=uri.getPath();
        if(!"GET".equals(request.getMethod()) || !"https".equals(uri.getScheme())
            || !"api.digikalajet.ir".equals(uri.getHost()) || path==null
            || !(path.startsWith("/v3/") || path.startsWith("/products/") || path.startsWith("/shop/") || path.startsWith("/fresh/") || path.startsWith("/search/")
                || path.startsWith("/v2/search/") || path.equals("/first-load/"))) return;
        // The user-selected location stays in private local preferences.
        // Only an exact fresh catalog coordinate + delivery-mode match can restore its label.
        // Changed catalog coordinates invalidate the prior label; no guessing a new area.
        String lat=uri.getQueryParameter("latitude"), lon=uri.getQueryParameter("longitude");
        // Jet sends the public delivery coordinates as request headers as well.
        for(Map.Entry<String,String> h:request.getRequestHeaders().entrySet()){
            if("latitude".equalsIgnoreCase(h.getKey()))lat=h.getValue();
            if("longitude".equalsIgnoreCase(h.getKey()))lon=h.getValue();
        }
        if(lat!=null && lon!=null) {
            String next=lat+"|"+lon;
            if(confirmedCoordinates.isEmpty()&&!catalogLocation.isEmpty() && !DeliveryChoice.sameCoordinates(catalogLocation,next)) {confirmedLocation="";confirmedMode="";}
            if(!DeliveryChoice.validCoordinates(next)){catalogLocation="";if(confirmedCoordinates.isEmpty()){confirmedLocation="";confirmedMode="";}return;}
            catalogLocation=next;
        }
        // Read only the public delivery-mode header, never auth or account headers.
        for(Map.Entry<String,String> entry:request.getRequestHeaders().entrySet())
            if("shipment-type".equalsIgnoreCase(entry.getKey()) && mode(entry.getValue())) observedMode=entry.getValue();
        if(savedChoice!=null&&savedChoice.isJet())observedMode="on_demand";
        if(!editingLocation && confirmedLocation.isEmpty() && savedChoice!=null) {
            String restored=savedChoice.restoreFromCatalog(catalogLocation,observedMode);
            if(!restored.isEmpty()) {confirmedLocation=restored;confirmedMode=observedMode;}
        }
        if(!confirmedLocation.isEmpty() && savedChoice!=null&&confirmedCoordinates.isEmpty()) savedChoice.rememberCoordinates(catalogLocation);
    }
    static boolean mode(String value) { return "scheduled".equals(value)||"on_demand".equals(value); }
    static boolean coordinatesMatch(String point){return DeliveryChoice.sameCoordinates(point,catalogLocation);}
    static String observedMode() { return observedMode; }
    // Explicit navigation must supersede any pending asynchronous router callback.
    static void cancelPendingNavigation(WebView view){if(tab==view)navigationId++;}
    static void navigate(WebView view,String url) {
        final int requestId=++navigationId;
        String current=view.getUrl();
        if(url.equals(current)) return;
        // Retain Redux and tab storage while changing the site's own router route.
        // A cold/unfinished document falls back to normal HTTPS navigation.
        if(current!=null && DigikalaActivity.retailer(Uri.parse(current))
            && Uri.parse(current).getHost().equals(Uri.parse(url).getHost())) {
            view.evaluateJavascript("Boolean(document.getElementById('root'))",ready->{
                if(requestId!=navigationId||tab!=view) return;
                if("true".equals(ready)) {
                    if(navigationScript==null){view.loadUrl(url);return;}
                    view.evaluateJavascript("("+navigationScript+")("+org.json.JSONObject.quote(url)+")",changed->{if(requestId==navigationId&&tab==view&&!"true".equals(changed))view.loadUrl(url);});
                } else view.loadUrl(url);
            });
        } else view.loadUrl(url);
    }
    static void release(Activity activity,WebView view) {
        if(tab!=view || owner.get()!=activity) return;
        navigationId++;
        CookieManager.getInstance().flush();
        if(view.getParent() instanceof ViewGroup) ((ViewGroup)view.getParent()).removeView(view);
        view.onPause();
        // Drop all callbacks that capture the old Activity; keep the tab and its state.
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r) {
                if(r.isForMainFrame() && DigikalaActivity.retailer(r.getUrl())) noticeNavigation(r.getUrl());
                return r.isForMainFrame()&&!DigikalaActivity.retailer(r.getUrl());
            }
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r) {
                observe(r);return null;
            }
            @Override public boolean onRenderProcessGone(WebView v,android.webkit.RenderProcessGoneDetail detail) {
                rendererGone(v);return true;
            }
        });
        view.setWebChromeClient(new WebChromeClient());
        context.setBaseContext(activity.getApplicationContext());owner.clear();
    }
    // Renderer failure is not a request to erase delivery or account state.
    static void rendererGone(WebView view) {
        if(tab!=view)return;
        navigationId++;
        tab=null;context=null;owner.clear();
        if(view.getParent() instanceof ViewGroup)((ViewGroup)view.getParent()).removeView(view);
        view.destroy();
    }
    static void discard() {
        navigationId++;
        if(tab!=null) {
            if(tab.getParent() instanceof ViewGroup) ((ViewGroup)tab.getParent()).removeView(tab);
            tab.destroy();
        }
        tab=null;context=null;owner.clear();changingLocation();editingLocation=false;
    }
}
