package com.mojtababrz.cartoptimizer;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.view.View;

/** Shared light/dark preference for app-owned native screens and dialogs. */
final class AppAppearance {
    static boolean night(Context context){return context.getSharedPreferences("cartwise-preferences",Context.MODE_PRIVATE).getBoolean("night",false);}
    static String theme(Context context){return context.getSharedPreferences("cartwise-preferences",Context.MODE_PRIVATE).getString("theme","simple");}
    static boolean validFont(String value){return java.util.Arrays.asList("auto","vazirmatn","amiri","inter","system").contains(value);}
    static String font(Context context){String value=context.getSharedPreferences("cartwise-preferences",Context.MODE_PRIVATE).getString("font","auto");return validFont(value)?value:"auto";}
    static int fontStyle(Context context){
        String value=font(context);
        if("amiri".equals(value))return R.style.AppFontAmiri;
        // Inter is bundled as WOFF2 for the web; use native sans-serif for Latin and
        // the existing Persian font for RTL native controls.
        if("system".equals(value)||("inter".equals(value)&&AppLanguage.direction(context)==View.LAYOUT_DIRECTION_LTR))return R.style.AppFontSystem;
        return R.style.AppFontVazirmatn;
    }
    static int paper(Context context){String theme=theme(context);return Color.parseColor(night(context)?theme.equals("modern")?"#101621":theme.equals("traditional")?"#191b19":"#121b18":theme.equals("modern")?"#EDF1F8":theme.equals("traditional")?"#F6EEDF":"#F4F6F3");}
    static int accent(Context context){String theme=theme(context);return Color.parseColor(night(context)?theme.equals("modern")?"#8CB5FF":theme.equals("traditional")?"#8FCEC8":"#85C8A3":theme.equals("modern")?"#165DCE":theme.equals("traditional")?"#164C78":"#286349");}
    static int dp(Context context,int value){return Math.round(value*context.getResources().getDisplayMetrics().density);}
    static int surface(Context c){return Color.parseColor(night(c)?theme(c).equals("modern")?"#1a2434":theme(c).equals("traditional")?"#252a26":"#1c2822":theme(c).equals("traditional")?"#fffdf7":"#ffffff");}
    static int line(Context c){return Color.parseColor(night(c)?theme(c).equals("modern")?"#33455e":theme(c).equals("traditional")?"#5a5746":"#394d42":theme(c).equals("modern")?"#d8dfec":theme(c).equals("traditional")?"#dfcfad":"#dce5df");}
    static int soft(Context c){return Color.parseColor(night(c)?theme(c).equals("modern")?"#233c61":theme(c).equals("traditional")?"#304643":"#294537":theme(c).equals("modern")?"#e8efff":theme(c).equals("traditional")?"#ede5d1":"#e7f0e4");}
    static void button(android.widget.Button b,boolean primary){
        Context c=b.getContext();int accent=accent(c);
        b.setAllCaps(false);b.setTextSize(14);b.setGravity(android.view.Gravity.CENTER);
        b.setMinHeight(dp(c,48));b.setMinimumHeight(dp(c,48));b.setMinWidth(0);b.setMinimumWidth(0);
        b.setPadding(dp(c,12),dp(c,10),dp(c,12),dp(c,10));
        b.setStateListAnimator(null);b.setElevation(0);b.setBackgroundTintList(null);
        int color=primary?(night(c)?Color.parseColor("#102019"):Color.WHITE):accent;
        b.setTextColor(new android.content.res.ColorStateList(new int[][]{new int[]{-android.R.attr.state_enabled},new int[]{}},new int[]{Color.parseColor(night(c)?"#89958e":"#78867e"),color}));
        android.graphics.drawable.StateListDrawable states=new android.graphics.drawable.StateListDrawable();
        states.addState(new int[]{-android.R.attr.state_enabled},buttonShape(c,paper(c),line(c)));
        states.addState(new int[]{},buttonShape(c,primary?accent:soft(c),primary?accent:line(c)));
        b.setBackground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(0x337F7F7F),states,null));
    }
    private static android.graphics.drawable.GradientDrawable buttonShape(Context c,int fill,int stroke){
        android.graphics.drawable.GradientDrawable d=new android.graphics.drawable.GradientDrawable();d.setColor(fill);d.setCornerRadius(dp(c,9));d.setStroke(dp(c,1),stroke);return d;
    }
    static void dialogButtons(android.app.AlertDialog dialog){
        for(int id:new int[]{android.app.AlertDialog.BUTTON_POSITIVE,android.app.AlertDialog.BUTTON_NEGATIVE,android.app.AlertDialog.BUTTON_NEUTRAL}){
            android.widget.Button b=dialog.getButton(id);if(b!=null)button(b,id==android.app.AlertDialog.BUTTON_POSITIVE);
        }
    }
    static void apply(Activity activity){
        activity.setTheme(night(activity)?R.style.AppThemeDark:R.style.AppTheme);
        activity.getTheme().applyStyle(fontStyle(activity),true);
        activity.getWindow().setStatusBarColor(paper(activity));activity.getWindow().setNavigationBarColor(paper(activity));
        int flags=activity.getWindow().getDecorView().getSystemUiVisibility();
        flags=night(activity)?flags&~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR:flags|View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if(android.os.Build.VERSION.SDK_INT>=26)flags=night(activity)?flags&~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR:flags|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        activity.getWindow().getDecorView().setSystemUiVisibility(flags);
    }
}
