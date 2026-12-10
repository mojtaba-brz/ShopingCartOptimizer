package com.mojtababrz.cartoptimizer;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.lifecycle.Lifecycle;
import android.content.Context;
import org.junit.Test;
import org.junit.After;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class BackgroundSearchServiceTest {
    @After public void cleanup(){
        Context context=androidx.test.core.app.ApplicationProvider.getApplicationContext();
        SearchForegroundService.stop(context);SearchResult.clear(context);
    }
    private void waitFor(boolean expected)throws Exception{
        for(int i=0;i<100;i++){if(SearchForegroundService.isActive()==expected)return;Thread.sleep(50);}
        assertEquals("Foreground search service state",expected,SearchForegroundService.isActive());
    }
    @Test public void immediateCancellationDoesNotLeaveAnUnpromotedForegroundService()throws Exception{
        try(ActivityScenario<MainActivity> activity=ActivityScenario.launch(RetailerFixtures.plannerIntent())){
            activity.onActivity(a->{
                assertTrue(SearchForegroundService.start(a));
                // No service lifecycle callback can run between these two calls.
                SearchForegroundService.stop(a);
                assertFalse(SearchForegroundService.isActive());
            });
            // The queued start must be allowed to promote and then stop. Wait
            // beyond Android's foreground-service start deadline to catch crashes.
            Thread.sleep(10000);
            assertFalse(SearchForegroundService.isActive());
            activity.onActivity(a->assertTrue(SearchForegroundService.start(a)));
            waitFor(true);
            activity.onActivity(SearchForegroundService::stop);
            waitFor(false);
        }
    }
    @Test public void foregroundSearchSurvivesActivityBackgroundAndReleasesOnCompletion()throws Exception{
        try(ActivityScenario<MainActivity> activity=ActivityScenario.launch(RetailerFixtures.plannerIntent())){
            activity.onActivity(a->assertTrue("Foreground service must start from a visible user-initiated search",SearchForegroundService.start(a)));
            waitFor(true);
            activity.moveToState(Lifecycle.State.CREATED);
            assertTrue("Service remains active after the Activity is backgrounded",SearchForegroundService.isActive());
            activity.moveToState(Lifecycle.State.RESUMED);
            activity.onActivity(SearchForegroundService::complete);
            waitFor(false);
        }
    }
}
