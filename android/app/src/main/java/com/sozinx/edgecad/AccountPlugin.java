package com.sozinx.edgecad;

import android.content.Intent;
import android.net.Uri;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/* Logging in to Xuan CAD (www/js/account.js): opens sozin-x.com in the tablet's browser, where the login is kept,
   and the Sozin-X Login app when nobody is logged in there. The website answers with a xuancad://login link (AndroidManifest.xml). */
@CapacitorPlugin(name = "Account")
public class AccountPlugin extends Plugin {

    private static final String LOGIN_APP = "com.sozinx.login";

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://sozin-x.com/")) { call.reject("Only sozin-x.com can be opened"); return; }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(i);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("No web browser was found");
        }
    }

    @PluginMethod
    public void loginApp(PluginCall call) {
        boolean opened = false;
        try {
            Intent i = getContext().getPackageManager().getLaunchIntentForPackage(LOGIN_APP);
            if (i != null) { getActivity().startActivity(i); opened = true; }
        } catch (RuntimeException ignored) { }
        JSObject o = new JSObject();
        o.put("opened", opened);
        call.resolve(o);
    }
}
