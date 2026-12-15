package com.mojtababrz.cartoptimizer;

import android.app.Activity;
import android.app.Dialog;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.webkit.WebViewAssetLoader;

/** Trusted app-owned tile map; it never embeds the retailer or requests GPS. */
final class DeliveryMap {
    interface Listener {void selected(JetAddressClient.Point point);}
    private final WebView web;
    private final Dialog dialog;
    private final TextView loading;
    private final String url;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private boolean closed,ready;
    private final Runnable timeout=this::showUnavailable;

    DeliveryMap(Activity activity,String coordinates,Listener listener){
        dialog=new Dialog(activity);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout body=new LinearLayout(activity);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setLayoutDirection(AppLanguage.direction(activity));
        body.setBackgroundColor(AppAppearance.paper(activity));
        int pad=dp(activity,12);
        body.setPadding(pad,pad,pad,pad);
        TextView title=new TextView(activity);
        title.setText(AppLanguage.text(activity,"انتخاب موقعیت روی نقشه"));
        title.setTextColor(AppAppearance.accent(activity));title.setTextSize(20);
        title.setPadding(0,0,0,pad);
        LinearLayout header=new LinearLayout(activity);header.setGravity(Gravity.CENTER_VERTICAL);
        header.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        Button back=new Button(activity);back.setId(R.id.address_close_map);back.setText(AppLanguage.text(activity,"بستن نقشه"));AppAppearance.button(back,false);back.setOnClickListener(v->dismiss());
        LinearLayout.LayoutParams closeParams=new LinearLayout.LayoutParams(-2,-2);closeParams.setMarginStart(pad);header.addView(back,closeParams);
        body.addView(header,new LinearLayout.LayoutParams(-1,-2));

        // A weighted, measured viewport, not a wrap-content WebView inside AlertDialog's
        // custom panel. The window and the web document now share the same actual height.
        FrameLayout viewport=new FrameLayout(activity);
        body.addView(viewport,new LinearLayout.LayoutParams(-1,0,1f));
        web=new WebView(activity);
        web.setBackgroundColor(AppAppearance.paper(activity));
        viewport.addView(web,new FrameLayout.LayoutParams(-1,-1));
        loading=new TextView(activity);
        loading.setGravity(Gravity.CENTER);loading.setPadding(pad,pad,pad,pad);
        loading.setTextColor(AppAppearance.accent(activity));
        loading.setBackgroundColor(AppAppearance.paper(activity));
        loading.setText(AppLanguage.text(activity,"در حال آماده‌سازی نقشه…"));
        viewport.addView(loading,new FrameLayout.LayoutParams(-1,-1));
        dialog.setContentView(body);
        dialog.setOnDismissListener(d->close());

        web.getSettings().setJavaScriptEnabled(true);web.getSettings().setGeolocationEnabled(false);web.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);web.getSettings().setSupportMultipleWindows(false);web.getSettings().setSupportZoom(false);
        web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);
        web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.getSettings().setUserAgentString(web.getSettings().getUserAgentString()+" Sabadchin/"+version(activity)+" (+https://github.com/mojtaba-brz/ShopingCartOptimizer)");
        WebViewAssetLoader assets=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(activity)).build();
        web.setWebChromeClient(new android.webkit.WebChromeClient(){
            @Override public void onPermissionRequest(android.webkit.PermissionRequest request){request.deny();}
            @Override public void onGeolocationPermissionsShowPrompt(String origin,android.webkit.GeolocationPermissions.Callback callback){callback.invoke(origin,false,false);}
        });
        web.setWebViewClient(new WebViewClient(){
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){return assets.shouldInterceptRequest(r.getUrl());}
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                if(r.isForMainFrame()&&r.getUrl().toString().equals("https://www.openstreetmap.org/copyright")){
                    try{activity.startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,r.getUrl()));}catch(android.content.ActivityNotFoundException ignored){}
                }return r.isForMainFrame();
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest r,android.webkit.WebResourceError error){if(r.isForMainFrame())showUnavailable();}
            @Override public boolean onRenderProcessGone(WebView v,android.webkit.RenderProcessGoneDetail detail){dismiss();return true;}
        });
        web.addJavascriptInterface(new Object(){
            @JavascriptInterface public void mapReady(){activity.runOnUiThread(()->{
                if(closed)return;ready=true;handler.removeCallbacks(timeout);loading.setVisibility(View.GONE);
            });}
            @JavascriptInterface public void select(String lat,String lon){
                String point=lat+"|"+lon;if(!DeliveryChoice.validCoordinates(point))return;
                activity.runOnUiThread(()->{if(closed||!ready)return;dismiss();listener.selected(new JetAddressClient.Point("نقشه","موقعیت روی نقشه",point));});
            }
        },"CartwiseMapBridge");
        String[] xy=DeliveryChoice.validCoordinates(coordinates)?coordinates.split("\\|"):new String[]{"35.6892","51.389"};
        url="https://appassets.androidplatform.net/assets/map.html?lat="+Uri.encode(xy[0])+"&lon="+Uri.encode(xy[1])+"&lang="+Uri.encode(AppLanguage.get(activity))+"&night="+AppAppearance.night(activity)+"&theme="+Uri.encode(AppAppearance.theme(activity))+"&font="+Uri.encode(AppAppearance.font(activity));
    }
    private static String version(Activity a){try{return a.getPackageManager().getPackageInfo(a.getPackageName(),0).versionName;}catch(Exception ignored){return "unknown";}}
    private static int dp(Activity a,int value){return Math.round(value*a.getResources().getDisplayMetrics().density);}
    void show(){
        dialog.show();
        Window window=dialog.getWindow();
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN|WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT);
        handler.postDelayed(timeout,12000);
        web.post(()->{if(!closed)web.loadUrl(url);});
    }
    private void showUnavailable(){
        if(closed||ready)return;
        loading.setText(AppLanguage.text(web.getContext(),"نقشه آماده نشد؛ نقشه را ببندید و دوباره تلاش کنید یا نشانی را جست‌وجو کنید."));
    }
    void dismiss(){dialog.dismiss();close();}
    private void close(){if(closed)return;closed=true;handler.removeCallbacksAndMessages(null);if(web.getParent() instanceof ViewGroup)((ViewGroup)web.getParent()).removeView(web);web.destroy();}
}
