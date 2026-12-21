package com.sozinx.edgecad;

import android.os.Bundle;
import android.view.MotionEvent;
import android.view.KeyEvent;
import android.view.InputDevice;
import android.util.Log;
import android.os.SystemClock;
import android.view.View;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // one update file in Downloads instead of a new copy every update (see ApkUpdatePlugin)
        registerPlugin(ApkUpdatePlugin.class);
        super.onCreate(savedInstanceState);
        // Android's own font size setting would only enlarge the text inside the web view, not the buttons around it,
        // so labels overlap. Keep text at 100%; Edge CAD's Settings > UI Scale sizes the whole interface instead.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setTextZoom(100);
        }
        fullScreen();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) { fullScreen(); }
    }

    // the drawing area fills the whole tablet screen; swipe in from an edge to see the system bars for a moment
    private void fullScreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        View root = getWindow().getDecorView();
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), root);
        bars.hide(WindowInsetsCompat.Type.systemBars());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    // ================= mouse middle button (wheel click) =================
    // Pressing the wheel on a mouse is used for navigation (pan / orbit). Android can also turn a wheel click
    // that the page did not "use up" into a system key (Back or Menu), which closed or hid the app, and a
    // bad input event must never take the whole app down. So: remember when the middle button is pressed,
    // swallow the system keys Android makes from it, and catch anything that goes wrong while handing
    // mouse events to the page.
    private long middleAt = 0;
    private boolean middleDown = false;

    private void noteMiddle(MotionEvent e) {
        if (e == null) return;
        try {
            boolean pressed = (e.getButtonState() & MotionEvent.BUTTON_TERTIARY) != 0;
            if (android.os.Build.VERSION.SDK_INT >= 23 && e.getActionButton() == MotionEvent.BUTTON_TERTIARY) pressed = true;
            if (pressed) middleAt = SystemClock.uptimeMillis();
            int a = e.getActionMasked();
            if (pressed && (a == MotionEvent.ACTION_DOWN || a == MotionEvent.ACTION_BUTTON_PRESS || a == MotionEvent.ACTION_MOVE)) middleDown = true;
            if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL
                || (a == MotionEvent.ACTION_BUTTON_RELEASE && (e.getButtonState() & MotionEvent.BUTTON_TERTIARY) == 0)) {
                if (middleDown) middleAt = SystemClock.uptimeMillis();
                middleDown = false;
            }
        } catch (Throwable ignored) { }
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent e) {
        noteMiddle(e);
        try {
            return super.dispatchTouchEvent(e);
        } catch (Throwable t) {
            Log.w("MiddleMouse", "touch/mouse event failed", t);
            return true;
        }
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        noteMiddle(e);
        try {
            return super.dispatchGenericMotionEvent(e);
        } catch (Throwable t) {
            Log.w("MiddleMouse", "mouse event failed", t);
            return true;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        // Esc key: give it to the page (close a menu, cancel a command...) and stop there. Android otherwise
        // turns an Esc the page didn't use into Back, and Back hides the app.
        if (k == KeyEvent.KEYCODE_ESCAPE) {
            try { super.dispatchKeyEvent(e); } catch (Throwable ignored) { }
            return true;
        }
        // a Back that Android made up from another key (Esc on some keyboards) is not a real Back press
        if (k == KeyEvent.KEYCODE_BACK && (e.getFlags() & KeyEvent.FLAG_FALLBACK) != 0) return true;
        if (k == KeyEvent.KEYCODE_BACK || k == KeyEvent.KEYCODE_MENU || k == KeyEvent.KEYCODE_APP_SWITCH) {
            boolean fromMouse = (e.getSource() & InputDevice.SOURCE_MOUSE) == InputDevice.SOURCE_MOUSE;
            boolean byWheel = middleDown || SystemClock.uptimeMillis() - middleAt < 600;
            // a wheel click is navigation, not Back / Menu (a real Back key or gesture still works)
            if (byWheel || (fromMouse && k != KeyEvent.KEYCODE_BACK)) return true;
        }
        return super.dispatchKeyEvent(e);
    }
}
