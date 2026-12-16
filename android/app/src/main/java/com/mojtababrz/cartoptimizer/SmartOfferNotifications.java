package com.mojtababrz.cartoptimizer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

/** A separate, optional alert channel; no product names, prices or address on the lock screen. */
final class SmartOfferNotifications {
    static final String ACTION_OPEN = "com.mojtababrz.cartoptimizer.SMART_OFFERS";
    private static final String CHANNEL = "sabadchin_smart_offers";
    private static final int ID = 7315;
    private SmartOfferNotifications() {}

    static boolean enabled(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || !manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return false;
        NotificationChannel existing = manager.getNotificationChannel(CHANNEL);
        return existing == null || existing.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static boolean post(Context context) {
        if (!enabled(context)) return false;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return false;
        try {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "پیشنهادهای سبدچین", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("پیشنهادهای جدید از پایش اختیاری قیمت");
            channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            manager.createNotificationChannel(channel);
            if (!enabled(context)) return false;
            Intent open = new Intent(context, MainActivity.class).setAction(ACTION_OPEN)
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent content = PendingIntent.getActivity(context, ID, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification notification = new Notification.Builder(context, CHANNEL)
                    .setSmallIcon(R.drawable.ic_search_notification)
                    .setContentTitle(AppLanguage.text(context,"سبدچین — پیشنهاد قیمت"))
                    .setContentText(AppLanguage.text(context,"یک پیشنهاد جدید در بخش پایش قیمت‌ها آماده است."))
                    .setContentIntent(content).setCategory(Notification.CATEGORY_STATUS)
                    .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).build();
            manager.notify(ID, notification);
            return true;
        } catch (RuntimeException error) { return false; }
    }

    static void cancel(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null) manager.cancel(ID);
    }
}
