package com.mojtababrz.cartoptimizer;

import android.os.Build;
import android.os.Bundle;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.test.runner.AndroidJUnitRunner;
import androidx.webkit.ProxyConfig;
import androidx.webkit.ProxyController;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayInputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Keep instrumentation fixtures on the actual HTTPS origin without reaching the live retailer. */
public final class OfflineTestRunner extends AndroidJUnitRunner {
    @Override public void onCreate(Bundle arguments) {
        // The real browser's service-worker registrations and caches must never
        // control a fixture document. Use a separate profile on supported OSes.
        if (Build.VERSION.SDK_INT >= 28) WebView.setDataDirectorySuffix("instrumentation");
        super.onCreate(arguments);
    }

    @Override public void onStart() {
        CountDownLatch applied = new CountDownLatch(1);
        runOnMainSync(() -> {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE))
                throw new IllegalStateException("Offline WebView tests require a WebView with proxy override support");
            // No direct fallback. Intercepted HTTPS fixtures and bundled assets
            // still load; unhandled live requests fail instead of registering
            // the retailer's service worker before fixture injection.
            ProxyConfig offline = new ProxyConfig.Builder()
                .addProxyRule("http://127.0.0.1:9").removeImplicitRules().build();
            ProxyController.getInstance().setProxyOverride(offline, Runnable::run, applied::countDown);
            ServiceWorkerController workers = ServiceWorkerController.getInstance();
            workers.getServiceWorkerWebSettings().setBlockNetworkLoads(true);
            workers.setServiceWorkerClient(new ServiceWorkerClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                    return new WebResourceResponse("text/plain", "UTF-8", 403, "Offline test", null,
                        new ByteArrayInputStream(new byte[0]));
                }
            });
        });
        try {
            if (!applied.await(15, TimeUnit.SECONDS))
                throw new IllegalStateException("Offline WebView proxy was not installed");
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Offline WebView setup interrupted", error);
        }
        android.util.Log.i("RetailerFixtures", "Offline WebView profile and proxy ready");
        super.onStart();
    }
}
