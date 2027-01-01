package com.sozinx.edgecad;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/* A drawing that another app hands to Xuan CAD (www/js/handoff.js): Open Earth's "Export to Xuan CAD" sends its blueprints this way.
   The intent filter in AndroidManifest.xml lets it in. The file is read once, when the page asks for it. */
@CapacitorPlugin(name = "OpenDrawing")
public class OpenDrawingPlugin extends Plugin {

    private static final int MAX = 40 * 1024 * 1024;
    private Uri waiting = null;

    @Override
    public void load() { keep(getActivity().getIntent()); }

    @Override
    protected void handleOnNewIntent(Intent intent) { // Xuan CAD was open already
        super.handleOnNewIntent(intent);
        if (keep(intent)) { notifyListeners("drawing", new JSObject()); }
    }

    private boolean keep(Intent i) {
        // opened again from the list of recent apps: Android repeats the old intent, but that drawing was opened before
        if (i == null || !Intent.ACTION_VIEW.equals(i.getAction()) || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        Uri u = i.getData();
        if (u == null || !ContentResolver.SCHEME_CONTENT.equals(u.getScheme())) return false; // a login link, for one
        waiting = u;
        return true;
    }

    @PluginMethod
    public void take(PluginCall call) { // { name, text }, or nothing in it when no drawing is waiting
        JSObject o = new JSObject();
        Uri u = waiting;
        waiting = null;
        if (u == null) { call.resolve(o); return; }
        try (InputStream in = getContext().getContentResolver().openInputStream(u)) {
            if (in == null) throw new IOException("no file");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] part = new byte[65536];
            for (int n; (n = in.read(part)) > 0; ) {
                out.write(part, 0, n);
                if (out.size() > MAX) { call.reject("That drawing is too large"); return; }
            }
            o.put("name", name(u));
            o.put("text", new String(out.toByteArray(), StandardCharsets.UTF_8));
            getActivity().setIntent(new Intent(getContext(), MainActivity.class)); // so a restart of the page does not open it again
            call.resolve(o);
        } catch (IOException | RuntimeException e) {
            call.reject("That drawing could not be opened");
        }
    }

    private String name(Uri u) {
        try (Cursor c = getContext().getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException ignored) { }
        return "Drawing.ecad";
    }
}
