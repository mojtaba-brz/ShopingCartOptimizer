package com.mojtababrz.cartoptimizer;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.Context;
import android.content.SharedPreferences;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class SmartWatchStateTest {
    private JSONObject watch(String id,String context,boolean paused,long attempted)throws Exception{
        return new JSONObject().put("id",id).put("kind","product").put("context",context)
            .put("intervalHours",6).put("paused",paused).put("lastAttempt",attempted<0?JSONObject.NULL:attempted)
            .put("history",new JSONArray()).put("items",new JSONArray().put(new JSONObject()
                .put("name","شیر").put("query","شیر").put("department","supermarket").put("quantity",1)));
    }
    private String snapshot(JSONObject... watches)throws Exception{
        JSONArray rows=new JSONArray();for(JSONObject w:watches)rows.put(w);
        return new JSONObject().put("schema",1).put("watches",rows).toString();
    }
    @Test public void persistedWatchRulesAndNetworkConstrainedJobAreScopedToAddress()throws Exception{
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        SharedPreferences delivery=context.getSharedPreferences("digikala-delivery",Context.MODE_PRIVATE);
        java.util.Map<String,?> previous=new java.util.HashMap<>(delivery.getAll());
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        long now=System.currentTimeMillis();
        try{
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->SmartWatchJobService.clear(context));
            DeliveryChoice choice=new DeliveryChoice(context);
            choice.rememberJet("ارسال به ونک","35.75|51.4");
            String key="[\"on_demand\",[35.75,51.4]]";
            JSONObject due=watch("due",key,false,-1),future=watch("future",key,false,now);
            JSONObject paused=watch("paused",key,true,-1),different=watch("different","[\"on_demand\",[35.8,51.4]]",false,-1);
            String raw=snapshot(due,future,paused,different);
            assertTrue(SmartWatchState.compareAndSet(context,"",raw));
            assertEquals(raw,SmartWatchState.read(context));
            assertFalse("Stale planner cannot overwrite a job result",SmartWatchState.compareAndSet(context,"",snapshot(future)));
            assertFalse("Reject malformed storage",SmartWatchState.compareAndSet(context,raw,"{}"));
            assertEquals("due",SmartWatchState.next(raw,choice,now).getString("id"));
            assertEquals(now+6*3_600_000L,SmartWatchState.dueAt(future,now));
            assertFalse(SmartWatchState.matches(different,choice));
            assertNull(SmartWatchState.next(snapshot(paused,different),choice,now));
            SmartWatchState.notifications(context,true);assertTrue(SmartWatchState.notifications(context));
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->SmartWatchJobService.schedule(context,60_000L));
            JobInfo job=scheduler.getPendingJob(SmartWatchJobService.JOB_ID);
            assertNotNull("OS has a persisted monitoring job",job);
            assertTrue(job.isPersisted());assertTrue(job.isRequireBatteryNotLow());
            assertEquals(JobInfo.NETWORK_TYPE_ANY,job.getNetworkType());
            assertEquals(SmartWatchJobService.class.getName(),job.getService().getClassName());
            assertTrue(job.getMinLatencyMillis()>=60_000L);
            assertTrue(SmartWatchState.compareAndSet(context,raw,snapshot(paused,different)));
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->SmartWatchJobService.schedule(context,60_000L));
            assertNull("No matching active watches means no polling",scheduler.getPendingJob(SmartWatchJobService.JOB_ID));
        }finally{
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->SmartWatchJobService.clear(context));
            SharedPreferences.Editor restore=delivery.edit().clear();
            for(java.util.Map.Entry<String,?> e:previous.entrySet()){
                Object v=e.getValue();if(v instanceof String)restore.putString(e.getKey(),(String)v);
                else if(v instanceof Long)restore.putLong(e.getKey(),(Long)v);
                else if(v instanceof Boolean)restore.putBoolean(e.getKey(),(Boolean)v);
                else if(v instanceof Integer)restore.putInt(e.getKey(),(Integer)v);
                else if(v instanceof Float)restore.putFloat(e.getKey(),(Float)v);
            }
            restore.commit();
        }
        assertEquals("",SmartWatchState.read(context));
        assertFalse(SmartWatchState.notifications(context));
        assertNull(scheduler.getPendingJob(SmartWatchJobService.JOB_ID));
    }
}
