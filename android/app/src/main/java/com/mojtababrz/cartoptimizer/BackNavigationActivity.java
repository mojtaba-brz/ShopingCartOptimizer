package com.mojtababrz.cartoptimizer;

import android.annotation.TargetApi;
import android.app.Activity;
import android.os.Build;

/** Platform back navigation, without an additional AndroidX Activity dependency. */
abstract class BackNavigationActivity extends Activity {
    private Runnable unregisterBack;

    protected abstract void handleBack();

    @Override protected void onStart() {
        super.onStart();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && unregisterBack == null) {
            unregisterBack = Api33.register(this, this::handleBack);
        }
    }

    @Override protected void onStop() {
        if (unregisterBack != null) {
            unregisterBack.run();
            unregisterBack = null;
        }
        super.onStop();
    }

    // The platform delivers back events through this method on Android 8–12.
    // Android 13+ uses the registered OnBackInvokedCallback instead.
    @SuppressWarnings("deprecation")
    @Override public final void onBackPressed() {
        handleBack();
    }

    // Keep references to API 33 classes out of the legacy Activity class.
    @TargetApi(33)
    private static final class Api33 {
        static Runnable register(Activity activity, Runnable action) {
            android.window.OnBackInvokedDispatcher dispatcher = activity.getOnBackInvokedDispatcher();
            android.window.OnBackInvokedCallback callback = action::run;
            dispatcher.registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
            return () -> dispatcher.unregisterOnBackInvokedCallback(callback);
        }
    }
}
