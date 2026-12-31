package com.sozinx.edgecad;

import android.content.Context;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.util.Base64;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/* Printing the PDF of a drawing (www/js/pdf.js). A web page inside an app has no print window of its own, so this opens Android's,
   which lists the printers and can also save a PDF. */
@CapacitorPlugin(name = "PrintPdf")
public class PrintPdfPlugin extends Plugin {

    @PluginMethod
    public void print(PluginCall call) { // { name, data: base64, paper, width and height in thousandths of an inch, color }
        final String name = call.getString("name", "Drawing.pdf");
        final int w = call.getInt("width", 8500), h = call.getInt("height", 11000);
        final String text = call.getString("data", "");
        final byte[] pdf;
        try { pdf = Base64.decode(text, Base64.DEFAULT); } catch (IllegalArgumentException e) { call.reject("That PDF is damaged"); return; }
        if (pdf.length == 0 || w <= 0 || h <= 0) { call.reject("There is nothing to print"); return; }
        final PrintAttributes how = new PrintAttributes.Builder()
            .setMediaSize(paper(call.getString("paper", ""), w, h))
            .setMinMargins(PrintAttributes.Margins.NO_MARGINS) // the PDF has its own
            .setColorMode(call.getBoolean("color", true) ? PrintAttributes.COLOR_MODE_COLOR : PrintAttributes.COLOR_MODE_MONOCHROME)
            .build();
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                if (pm == null) { call.reject("This device cannot print"); return; }
                pm.print(name, new Pages(name, pdf), how);
                call.resolve();
            } catch (RuntimeException e) { // no print service on this device
                call.reject("The print window could not be opened");
            }
        });
    }

    // the sizes Android has a name for, so a printer that has that paper is matched to it; any other size as it is
    private static PrintAttributes.MediaSize paper(String id, int w, int h) {
        PrintAttributes.MediaSize m;
        switch (id == null ? "" : id) {
            case "letter": m = PrintAttributes.MediaSize.NA_LETTER; break;
            case "legal": m = PrintAttributes.MediaSize.NA_LEGAL; break;
            case "tabloid": m = PrintAttributes.MediaSize.NA_TABLOID; break;
            case "A5": m = PrintAttributes.MediaSize.ISO_A5; break;
            case "A4": m = PrintAttributes.MediaSize.ISO_A4; break;
            case "A3": m = PrintAttributes.MediaSize.ISO_A3; break;
            case "A2": m = PrintAttributes.MediaSize.ISO_A2; break;
            case "A1": m = PrintAttributes.MediaSize.ISO_A1; break;
            case "A0": m = PrintAttributes.MediaSize.ISO_A0; break;
            default: return new PrintAttributes.MediaSize("xuancad_" + w + "x" + h, (w / 1000f) + " x " + (h / 1000f) + " in", w, h);
        }
        return w > h ? m.asLandscape() : m.asPortrait();
    }

    private static class Pages extends PrintDocumentAdapter {
        private final String name;
        private final byte[] pdf;

        Pages(String name, byte[] pdf) { this.name = name; this.pdf = pdf; }

        @Override
        public void onLayout(PrintAttributes before, PrintAttributes now, CancellationSignal stop, LayoutResultCallback done, Bundle extras) {
            if (stop.isCanceled()) { done.onLayoutCancelled(); return; }
            done.onLayoutFinished(new PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(1).build(), !now.equals(before));
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor to, CancellationSignal stop, WriteResultCallback done) {
            try (OutputStream out = new FileOutputStream(to.getFileDescriptor())) {
                out.write(pdf);
                done.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
            } catch (IOException e) {
                done.onWriteFailed("The PDF could not be sent to the printer");
            }
        }
    }
}
