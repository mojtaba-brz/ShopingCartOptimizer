package com.mojtababrz.cartoptimizer;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/** Single local watch snapshot shared by the planner and the scheduled job. */
final class SmartWatchState {
    private static final String PREFS = "smart-watch-state";
    private static final String DATA = "watches", NOTIFY = "notify";
    private static final int MAX_BYTES = 1_500_000;
    private static final long HOUR = 3_600_000L;
    private SmartWatchState() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
    static synchronized String read(Context context) { return prefs(context).getString(DATA, ""); }
    static synchronized boolean compareAndSet(Context context, String expected, String next) {
        if (expected == null || next == null || !expected.equals(read(context)) || !valid(next)) return false;
        return prefs(context).edit().putString(DATA, next).commit();
    }
    static synchronized boolean notifications(Context context) { return prefs(context).getBoolean(NOTIFY, false); }
    static synchronized void notifications(Context context, boolean enabled) { prefs(context).edit().putBoolean(NOTIFY, enabled).apply(); }
    static synchronized void clear(Context context) { prefs(context).edit().clear().commit(); }
    private static boolean valid(String raw) {
        if (raw.isEmpty()) return true;
        if (raw.length() > MAX_BYTES || raw.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_BYTES) return false;
        try {
            JSONObject data = new JSONObject(raw);
            JSONArray watches = data.getJSONArray("watches");
            if (data.getInt("schema") != 1 || watches.length() > 30) return false;
            java.util.HashSet<String> ids = new java.util.HashSet<>();
            for (int i=0;i<watches.length();i++) {
                JSONObject w=watches.getJSONObject(i);
                String id=w.getString("id"),kind=w.getString("kind");
                JSONArray items=w.getJSONArray("items");
                if(id.isEmpty()||id.length()>100||!ids.add(id)||!(kind.equals("product")||kind.equals("basket"))
                    ||items.length()<1||items.length()>15||kind.equals("product")&&items.length()!=1
                    ||w.getInt("intervalHours")<1||w.getInt("intervalHours")>168
                    ||w.getJSONArray("history").length()>32) return false;
                JSONArray ctx=new JSONArray(w.getString("context"));
                JSONArray xy=ctx.getJSONArray(1);
                if(ctx.length()!=2||xy.length()!=2||!RetailerSession.mode(ctx.getString(0))
                    ||!DeliveryChoice.validCoordinates(xy.getDouble(0)+"|"+xy.getDouble(1)))return false;
                for(int n=0;n<items.length();n++){
                    JSONObject item=items.getJSONObject(n);
                    String name=item.getString("name"),query=item.getString("query");
                    if(name.trim().isEmpty()||name.length()>200||query.trim().isEmpty()||query.length()>200
                        ||item.getInt("quantity")<1||item.getInt("quantity")>50||item.getString("department").length()>60)return false;
                }
            }
            return true;
        }catch(Exception e){return false;}
    }
    static boolean matches(JSONObject watch,DeliveryChoice choice) {
        if(!choice.hasConfiguredAddress())return false;
        try{
            JSONArray ctx=new JSONArray(watch.getString("context")),xy=ctx.getJSONArray(1);
            return ctx.getString(0).equals(choice.mode())&&DeliveryChoice.sameCoordinates(xy.getDouble(0)+"|"+xy.getDouble(1),choice.coordinates());
        }catch(Exception e){return false;}
    }
    static long dueAt(JSONObject watch,long now){
        if(watch.isNull("lastAttempt"))return now;
        long last=watch.optLong("lastAttempt",now),interval=watch.optInt("intervalHours",6)*HOUR;
        if(last>now)return now+interval; // Clock rollback must not create a tight loop.
        return last+interval;
    }
    static JSONObject next(String raw,DeliveryChoice choice,long now) {
        if(raw==null||raw.isEmpty())return null;
        try{
            JSONArray watches=new JSONObject(raw).getJSONArray("watches");JSONObject selected=null;long earliest=Long.MAX_VALUE;
            for(int i=0;i<watches.length();i++){
                JSONObject w=watches.getJSONObject(i);if(w.optBoolean("paused")||!matches(w,choice))continue;
                long due=dueAt(w,now);if(due<earliest||due==earliest&&selected!=null&&w.getJSONArray("items").length()>selected.getJSONArray("items").length()){earliest=due;selected=w;}
            }
            return selected;
        }catch(Exception e){return null;}
    }
}
