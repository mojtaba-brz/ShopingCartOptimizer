package com.mojtababrz.cartoptimizer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/** Keeps a user-started retailer search alive while the screen is locked or the task is backgrounded. */
public final class SearchForegroundService extends Service {
    private static final String CHANNEL="sabadchin_search";
    private static final int NOTIFICATION_ID=7314;
    private static final String START="com.mojtababrz.cartoptimizer.SEARCH_START";
    private static volatile SearchForegroundService instance;
    private static volatile boolean active;
    private static volatile boolean completionPending;
    private PowerManager.WakeLock wakeLock;

    static boolean start(Context context) {
        active=true;
        try {
            Intent intent=new Intent(context,SearchForegroundService.class).setAction(START);
            if(Build.VERSION.SDK_INT>=26)context.startForegroundService(intent);else context.startService(intent);
            return true;
        } catch(RuntimeException error) {
            active=false;completionPending=false;return false;
        }
    }
    static boolean isActive(){return active;}
    static void stop(Context context) {
        SearchForegroundService service=instance;
        if(service!=null)service.stopNow();
        else {active=false;completionPending=false;context.stopService(new Intent(context,SearchForegroundService.class));}
    }
    static void complete(Context context) {
        SearchForegroundService service=instance;
        if(service!=null)service.completeNow();
        else if(active)completionPending=true;
    }

    @Override public void onCreate() {
        super.onCreate();instance=this;
        NotificationManager manager=getSystemService(NotificationManager.class);
        if(manager!=null&&Build.VERSION.SDK_INT>=26) {
            NotificationChannel channel=new NotificationChannel(CHANNEL,"جست‌وجوی سبدچین",NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("وضعیت جست‌وجوی فعال لیست خرید");
            manager.createNotificationChannel(channel);
        }
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        active=true;instance=this;
        Notification notification=notification(false);
        if(Build.VERSION.SDK_INT>=29)startForeground(NOTIFICATION_ID,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        else startForeground(NOTIFICATION_ID,notification);
        acquireWakeLock();
        if(completionPending){completionPending=false;completeNow();}
        return START_NOT_STICKY;
    }
    private Notification notification(boolean completed) {
        Intent open=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content=PendingIntent.getActivity(this,7314,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this,CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle(completed?"جست‌وجوی سبدچین تمام شد":"سبدچین")
            .setContentText(completed?"نتایج آماده مشاهده‌اند؛ برای باز کردن برنامه لمس کنید.":"جست‌وجوی لیست خرید در پس‌زمینه ادامه دارد.")
            .setContentIntent(content).setCategory(Notification.CATEGORY_SERVICE)
            .setOnlyAlertOnce(true).setOngoing(!completed).setAutoCancel(completed)
            .setVisibility(Notification.VISIBILITY_PRIVATE).build();
    }
    private void acquireWakeLock() {
        PowerManager manager=getSystemService(PowerManager.class);
        if(manager==null)return;
        if(wakeLock==null){wakeLock=manager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,getPackageName()+":shopping-search");wakeLock.setReferenceCounted(false);}
        if(!wakeLock.isHeld())wakeLock.acquire(45L*60L*1000L);
    }
    private void releaseWakeLock(){if(wakeLock!=null&&wakeLock.isHeld())wakeLock.release();}
    private void stopNow() {
        active=false;completionPending=false;releaseWakeLock();
        stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
    }
    private void completeNow() {
        active=false;completionPending=false;releaseWakeLock();
        stopForeground(STOP_FOREGROUND_DETACH);
        try {NotificationManager manager=getSystemService(NotificationManager.class);if(manager!=null)manager.notify(NOTIFICATION_ID,notification(true));}
        catch(SecurityException ignored) {}
        stopSelf();
    }
    @Override public void onTaskRemoved(Intent rootIntent) {
        // stopWithTask=false: the explicit user-started search must outlive removal of its UI task.
        super.onTaskRemoved(rootIntent);
    }
    @Override public void onTimeout(int startId,int foregroundServiceType) {stopNow();}
    @Override public void onDestroy() {
        releaseWakeLock();if(instance==this)instance=null;active=false;completionPending=false;super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent){return null;}
}
