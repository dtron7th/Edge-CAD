package com.sozinx.edgecad;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import androidx.core.content.FileProvider;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/* Copying a picture out of the chat (write, www/js/viewer.js) and pasting one into Xuan AI (read, www/js/ai.js). A web page inside an app can't read pictures from Android's clipboard,
   so this does. It only looks when the person pastes, and gives back a JPEG no larger than the chat needs. */
@CapacitorPlugin(name = "ClipImage")
public class ClipImagePlugin extends Plugin {

    private static final int MAX = 1500; // pixels, the longest side

    @PluginMethod
    public void read(PluginCall call) { // { data: "data:image/jpeg;base64,..." }, or nothing in it when no picture was copied
        JSObject o = new JSObject();
        try {
            Uri uri = picture();
            if (uri != null) {
                Bitmap b = load(uri);
                if (b == null) { call.reject("That picture could not be opened"); return; }
                o.put("data", jpeg(b));
            }
            call.resolve(o);
        } catch (Exception | OutOfMemoryError e) { // the app it was copied from is gone, or the file is damaged
            call.reject("That picture could not be opened");
        }
    }

    @PluginMethod
    public void write(PluginCall call) { // { data: "data:image/jpeg;base64,..." }: puts the picture on Android's clipboard for any app
        String data = call.getString("data", "");
        int comma = data == null ? -1 : data.indexOf(',');
        if (comma < 0 || !data.startsWith("data:image/")) { call.reject("There is no picture to copy"); return; }
        try {
            byte[] bytes = Base64.decode(data.substring(comma + 1), Base64.DEFAULT);
            File dir = new File(getContext().getCacheDir(), "copied");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no folder");
            File[] old = dir.listFiles(); // only the last copied picture is kept
            if (old != null) for (File f : old) f.delete();
            File file = new File(dir, "Xuan CAD " + System.currentTimeMillis() + (data.startsWith("data:image/png") ? ".png" : ".jpg")); // a new name each time, so no app shows the one before
            try (OutputStream out = new FileOutputStream(file)) { out.write(bytes); }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) throw new IOException("no clipboard");
            cm.setPrimaryClip(ClipData.newUri(getContext().getContentResolver(), "Picture", uri)); // Android lets the app that pastes it read the file
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("The picture could not be copied");
        }
    }

    private Uri picture() {
        ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData clip = cm == null ? null : cm.getPrimaryClip();
        if (clip == null) return null;
        ContentResolver files = getContext().getContentResolver();
        ClipDescription about = clip.getDescription();
        for (int i = 0; i < clip.getItemCount(); i++) {
            Uri uri = clip.getItemAt(i).getUri();
            if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) continue;
            String type = files.getType(uri);
            if (type != null ? type.startsWith("image/") : about != null && about.hasMimeType("image/*")) return uri;
        }
        return null;
    }

    private Bitmap load(Uri uri) throws IOException {
        ContentResolver files = getContext().getContentResolver();
        if (Build.VERSION.SDK_INT >= 28) { // also turns photos the right way up
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(files, uri), (d, info, src) -> {
                d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                int w = info.getSize().getWidth(), h = info.getSize().getHeight();
                float k = Math.min(1f, (float) MAX / Math.max(w, h));
                d.setTargetSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
            });
        }
        BitmapFactory.Options size = new BitmapFactory.Options();
        size.inJustDecodeBounds = true;
        try (InputStream in = files.openInputStream(uri)) { BitmapFactory.decodeStream(in, null, size); }
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inSampleSize = 1;
        while (Math.max(size.outWidth, size.outHeight) / (o.inSampleSize * 2) >= MAX) o.inSampleSize *= 2;
        try (InputStream in = files.openInputStream(uri)) { return BitmapFactory.decodeStream(in, null, o); }
    }

    private String jpeg(Bitmap b) {
        Bitmap page = Bitmap.createBitmap(b.getWidth(), b.getHeight(), Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(page);
        c.drawColor(Color.WHITE); // see-through parts would turn black in a JPEG
        c.drawBitmap(b, 0, 0, null);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        page.compress(Bitmap.CompressFormat.JPEG, 90, out);
        return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }
}
