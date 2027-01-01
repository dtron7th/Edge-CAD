package com.sozinx.edgecad;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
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
        registerPlugin(StartWindowPlugin.class);
        registerPlugin(AccountPlugin.class);
        registerPlugin(ClipImagePlugin.class);
        registerPlugin(PrintPdfPlugin.class);
        registerPlugin(OpenDrawingPlugin.class);
        super.onCreate(savedInstanceState);
        // the start window floats over the home screen (the theme AppTheme.StartWindow makes the app see-through)
        // Capacitor switched to its own theme above, and repaints the window with that theme's background a moment later
        setTheme(R.style.AppTheme_StartWindow);
        paint(Color.TRANSPARENT);
        // if the page never shows its start window, don't leave an invisible app over the home screen
        giveUp.postDelayed(this::checkStartWindow, 15000);
        // Android's own font size setting would only enlarge the text inside the web view, not the buttons around it,
        // so labels overlap. Keep text at 100%; Xuan CAD's Settings > UI Scale sizes the whole interface instead.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setTextZoom(100);
        }
        fullScreen();
    }

    // ================= start window (see StartWindowPlugin) =================
    private final Handler giveUp = new Handler(Looper.getMainLooper());
    private boolean floating = true;

    private void paint(int color) {
        getWindow().setBackgroundDrawable(new ColorDrawable(color));
        if (getBridge() != null && getBridge().getWebView() != null) { getBridge().getWebView().setBackgroundColor(color); }
    }

    private void checkStartWindow() { // still nothing heard from the page: look for its start window before going solid
        if (getBridge() == null || getBridge().getWebView() == null) { startWindowDone(); return; }
        getBridge().getWebView().evaluateJavascript("!!document.querySelector('.Splash')", up -> { if (!"true".equals(up)) startWindowDone(); });
    }

    void startWindowReady() { giveUp.removeCallbacksAndMessages(null); }

    void startWindowDone() { // the drawing opens: a normal full screen app from here on
        giveUp.removeCallbacksAndMessages(null);
        if (!floating || isFinishing()) return;
        floating = false;
        setTheme(R.style.AppTheme_NoActionBar);
        paint(Color.parseColor("#181818"));
        if (Build.VERSION.SDK_INT >= 30) { setTranslucent(false); } // the home screen behind can rest now
        fullScreen();
    }

    @Override
    public void onDestroy() {
        giveUp.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) { fullScreen(); }
    }

    // the drawing area fills the whole tablet screen; swipe in from an edge to see the system bars for a moment
    private void fullScreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (floating) return; // the home screen keeps its bars while the start window is up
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
