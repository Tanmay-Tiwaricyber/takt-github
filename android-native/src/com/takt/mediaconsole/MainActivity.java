package com.takt.mediaconsole;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.IOException;
import java.util.Locale;

/** Hosts the exported web UI at a local, intercepted origin; no remote code is injected. */
public class MainActivity extends Activity {
    private static final String HOST = "takt.local";
    private WebView webView;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        webView = new WebView(this);
        webView.setBackgroundColor(0xff09090b);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"http".equals(uri.getScheme()) || !HOST.equals(uri.getHost())) return null;
                String path = uri.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                if (path.contains("..")) return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", null, null);
                String name = path.substring(1);
                String lower = name.toLowerCase(Locale.ROOT);
                String mime = lower.endsWith(".html") ? "text/html" : lower.endsWith(".js") ? "application/javascript" : lower.endsWith(".css") ? "text/css" : lower.endsWith(".png") ? "image/png" : lower.endsWith(".svg") ? "image/svg+xml" : lower.endsWith(".woff2") ? "font/woff2" : lower.endsWith(".txt") ? "text/plain" : "application/octet-stream";
                try { return new WebResourceResponse(mime, "UTF-8", getAssets().open("web/" + name)); }
                catch (IOException e) { return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null); }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("http".equals(uri.getScheme()) && HOST.equals(uri.getHost())) return false;
                if ("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (Exception e) { Toast.makeText(MainActivity.this, "No app available to open this link", Toast.LENGTH_SHORT).show(); }
                }
                return true;
            }
        });
        webView.setDownloadListener(new DownloadListener() {
            @Override public void onDownloadStart(String url, String userAgent, String disposition, String mime, long length) {
            try {
                Uri uri = Uri.parse(url);
                if (!"http".equals(uri.getScheme()) && !"https".equals(uri.getScheme())) return;
                DownloadManager.Request request = new DownloadManager.Request(uri);
                request.setMimeType(mime);
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, disposition, mime));
                ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(request);
                Toast.makeText(MainActivity.this, "Saving to Downloads", Toast.LENGTH_SHORT).show();
            } catch (Exception e) { Toast.makeText(MainActivity.this, "Unable to save file", Toast.LENGTH_LONG).show(); }
            }
        });
        setContentView(webView);
        webView.loadUrl("http://" + HOST + "/");
    }

    @Override public void onBackPressed() {
        if (webView.canGoBack()) webView.goBack(); else super.onBackPressed();
    }
}
