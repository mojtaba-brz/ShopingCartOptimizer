package com.mojtababrz.cartoptimizer;

import org.json.JSONObject;

/** A bounded, canonical item-only exchange format, used on both sides of Android sharing. */
final class SharedShoppingList {
    private SharedShoppingList(){}
    // Prevent untrusted deeply nested text from reaching the recursive JSON parser.
    // The exchange has exactly three structural levels; quoted product text is opaque.
    private static boolean boundedStructure(String raw){
        int depth=0;boolean quoted=false,escaped=false;
        for(int i=0;i<raw.length();i++){
            char ch=raw.charAt(i);
            if(quoted){if(escaped)escaped=false;else if(ch=='\\')escaped=true;else if(ch=='"')quoted=false;continue;}
            if(ch=='"')quoted=true;
            else if(ch=='{'||ch=='['){if(++depth>3)return false;}
            else if(ch=='}'||ch==']'){if(--depth<0)return false;}
            else if(ch=='\''||ch=='/'||ch=='#')return false;
        }
        return !quoted&&!escaped&&depth==0;
    }
    static String canonical(String raw){
            if(raw==null||raw.length()>20000||!boundedStructure(raw))return null;
            final String payload;
            try{
                org.json.JSONTokener tokener=new org.json.JSONTokener(raw);
                Object parsed=tokener.nextValue();
                if(!(parsed instanceof JSONObject)||tokener.nextClean()!=0)return null;
                JSONObject input=(JSONObject)parsed;
                if(input.length()!=2||!"sabadchin-list-1".equals(input.getString("schema")))return null;
                org.json.JSONArray items=input.getJSONArray("items"),clean=new org.json.JSONArray();
                if(items.length()<1||items.length()>15)return null;
                for(int i=0;i<items.length();i++){
                    JSONObject item=items.getJSONObject(i);
                    if(item.length()!=3)return null;
                    Object name=item.get("name"),quantity=item.get("quantity"),department=item.get("department");
                    if(!(name instanceof String)||((String)name).trim().isEmpty()||((String)name).length()>300||!(quantity instanceof Number)||!(department instanceof String))return null;
                    double n=((Number)quantity).doubleValue();
                    if(!Double.isFinite(n)||n!=Math.rint(n)||n<1||n>50||!((String)department).matches("supermarket|pastry|produce|meat_shop|bakery|pet_shop|all_mart"))return null;
                    clean.put(new JSONObject().put("name",name).put("quantity",(int)n).put("department",department));
                }
                payload=new JSONObject().put("schema","sabadchin-list-1").put("items",clean).toString();
            }catch(Exception e){return null;}
        return payload;
    }
}
