package com.mymoney.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

public class MainActivity extends AppCompatActivity {

    private static final String APP_URL = "https://mymoneyroi.netlify.app/";

    private FrameLayout webViewContainer;
    private WebView webView;
    private ProgressBar progressBar;
    private LinearLayout errorLayout;
    private TextView errorTitle;
    private TextView errorMessage;
    private AlertDialog activeConfirmDialog;
    private boolean hasMainFrameError = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        webViewContainer = findViewById(R.id.webViewContainer);
        progressBar = findViewById(R.id.progressBar);
        errorLayout = findViewById(R.id.errorLayout);
        errorTitle = findViewById(R.id.errorTitle);
        errorMessage = findViewById(R.id.errorMessage);
        Button btnRetry = findViewById(R.id.btnRetry);
        Button btnOpenBrowser = findViewById(R.id.btnOpenBrowser);

        btnRetry.setOnClickListener(v -> loadAppUrl());
        btnOpenBrowser.setOnClickListener(v -> openInExternalBrowser(APP_URL));

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (activeConfirmDialog != null && activeConfirmDialog.isShowing()) {
                    activeConfirmDialog.dismiss();
                    return;
                }
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    showExitConfirmationDialog();
                }
            }
        });

        initWebView();
        loadAppUrl();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void initWebView() {
        try {
            WebView instance = new WebView(this);
            instance.setLayoutParams(new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));

            WebSettings settings = instance.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            settings.setAllowFileAccess(false);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setLoadWithOverviewMode(true);
            settings.setUseWideViewPort(true);
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
            }

            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                cookieManager.setAcceptThirdPartyCookies(instance, true);
            }

            instance.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && request != null && request.getUrl() != null) {
                        return handleExternalUri(request.getUrl().toString());
                    }
                    return false;
                }

                @SuppressWarnings("deprecation")
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, String url) {
                    return handleExternalUri(url);
                }

                @Override
                public void onPageStarted(WebView view, String url, Bitmap favicon) {
                    hasMainFrameError = false;
                    errorLayout.setVisibility(View.GONE);
                    progressBar.setVisibility(View.VISIBLE);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    progressBar.setVisibility(View.GONE);
                    if (!hasMainFrameError) {
                        webViewContainer.setVisibility(View.VISIBLE);
                        errorLayout.setVisibility(View.GONE);
                    }
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                        showErrorState(
                                "Tidak dapat terhubung ke server",
                                "Periksa koneksi internet Anda lalu tekan Coba Lagi."
                        );
                    }
                }

                @SuppressWarnings("deprecation")
                @Override
                public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M && failingUrl != null && failingUrl.startsWith(APP_URL)) {
                        showErrorState(
                                "Tidak dapat terhubung ke server",
                                "Periksa koneksi internet Anda lalu tekan Coba Lagi."
                        );
                    }
                }

                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    if (view != null) {
                        webViewContainer.removeView(view);
                        try {
                            view.destroy();
                        } catch (Throwable ignored) {
                        }
                    }
                    webView = null;
                    initWebView();
                    loadAppUrl();
                    return true;
                }
            });

            instance.setWebChromeClient(new WebChromeClient() {
                @Override
                public void onProgressChanged(WebView view, int newProgress) {
                    progressBar.setProgress(newProgress);
                    if (newProgress >= 100) {
                        progressBar.setVisibility(View.GONE);
                    }
                }

                @Override
                public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                    if (!isActivityAlive()) {
                        result.cancel();
                        return true;
                    }
                    new AlertDialog.Builder(MainActivity.this)
                            .setMessage(message)
                            .setPositiveButton("OK", (dialog, which) -> result.confirm())
                            .setOnCancelListener(dialog -> result.cancel())
                            .show();
                    return true;
                }

                @Override
                public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                    showConfirmDialog(
                            "Konfirmasi",
                            message,
                            "Batal",
                            "Ya",
                            true,
                            result::confirm,
                            result::cancel
                    );
                    return true;
                }
            });

            webViewContainer.removeAllViews();
            webViewContainer.addView(instance);
            webView = instance;
        } catch (Throwable err) {
            webView = null;
            showErrorState(
                    "Komponen WebView perangkat bermasalah",
                    "Perbarui Android System WebView di Play Store atau buka My Money melalui browser."
            );
        }
    }

    private void showExitConfirmationDialog() {
        showConfirmDialog(
                "Keluar Aplikasi",
                "Apakah Anda yakin ingin keluar dari aplikasi?",
                "Batal",
                "Ya, Keluar",
                true,
                this::finishAndFlush,
                null
        );
    }

    private void showConfirmDialog(
            String title,
            String message,
            String cancelLabel,
            String positiveLabel,
            boolean isDestructive,
            Runnable onConfirm,
            Runnable onCancel
    ) {
        if (!isActivityAlive() || (activeConfirmDialog != null && activeConfirmDialog.isShowing())) {
            if (onCancel != null) {
                onCancel.run();
            }
            return;
        }

        View dialogView = LayoutInflater.from(this).inflate(R.layout.dialog_confirm, null);
        TextView tvTitle = dialogView.findViewById(R.id.dialogTitle);
        TextView tvMessage = dialogView.findViewById(R.id.dialogMessage);
        TextView btnCancel = dialogView.findViewById(R.id.btnDialogCancel);
        TextView btnConfirm = dialogView.findViewById(R.id.btnDialogConfirm);

        tvTitle.setText(title);
        tvMessage.setText(message);
        btnCancel.setText(cancelLabel);
        btnConfirm.setText(positiveLabel);

        if (isDestructive) {
            btnConfirm.setBackgroundResource(R.drawable.bg_btn_exit);
            btnConfirm.setTextColor(ContextCompat.getColor(this, R.color.btn_exit_text));
        } else {
            btnConfirm.setBackgroundResource(R.drawable.bg_btn_primary);
            btnConfirm.setTextColor(ContextCompat.getColor(this, R.color.btn_primary_text));
        }

        AlertDialog dialog = new AlertDialog.Builder(this)
                .setView(dialogView)
                .setCancelable(true)
                .create();

        if (dialog.getWindow() != null) {
            dialog.getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        }

        final boolean[] resolved = {false};

        btnCancel.setOnClickListener(v -> {
            if (!resolved[0]) {
                resolved[0] = true;
                dialog.dismiss();
                if (onCancel != null) {
                    onCancel.run();
                }
            }
        });

        btnConfirm.setOnClickListener(v -> {
            if (!resolved[0]) {
                resolved[0] = true;
                dialog.dismiss();
                if (onConfirm != null) {
                    onConfirm.run();
                }
            }
        });

        dialog.setOnCancelListener(d -> {
            if (!resolved[0]) {
                resolved[0] = true;
                if (onCancel != null) {
                    onCancel.run();
                }
            }
        });

        dialog.setOnDismissListener(d -> {
            if (activeConfirmDialog == dialog) {
                activeConfirmDialog = null;
            }
            if (!resolved[0]) {
                resolved[0] = true;
                if (onCancel != null) {
                    onCancel.run();
                }
            }
        });

        activeConfirmDialog = dialog;
        dialog.show();
    }

    private boolean isActivityAlive() {
        if (isFinishing()) {
            return false;
        }
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.JELLY_BEAN_MR1 || !isDestroyed();
    }

    private void finishAndFlush() {
        flushCookies();
        finish();
    }

    private void flushCookies() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                CookieManager.getInstance().flush();
            }
        } catch (Throwable ignored) {
        }
    }

    private void loadAppUrl() {
        if (webView == null) {
            initWebView();
        }
        if (webView != null) {
            hasMainFrameError = false;
            errorLayout.setVisibility(View.GONE);
            webViewContainer.setVisibility(View.VISIBLE);
            webView.loadUrl(APP_URL);
        }
    }

    private boolean handleExternalUri(String url) {
        if (url == null || url.isEmpty()) {
            return false;
        }
        String lower = url.toLowerCase();
        if (lower.startsWith("http://") || lower.startsWith("https://")) {
            return false;
        }
        openInExternalBrowser(url);
        return true;
    }

    private void openInExternalBrowser(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(intent);
        } catch (Throwable ignored) {
        }
    }

    private void showErrorState(String title, String message) {
        hasMainFrameError = true;
        progressBar.setVisibility(View.GONE);
        webViewContainer.setVisibility(View.GONE);
        errorTitle.setText(title);
        errorMessage.setText(message);
        errorLayout.setVisibility(View.VISIBLE);
    }

    @Override
    protected void onPause() {
        super.onPause();
        flushCookies();
    }

    @Override
    protected void onDestroy() {
        if (activeConfirmDialog != null && activeConfirmDialog.isShowing()) {
            try {
                activeConfirmDialog.dismiss();
            } catch (Throwable ignored) {
            }
            activeConfirmDialog = null;
        }
        if (webView != null) {
            try {
                webViewContainer.removeView(webView);
                webView.stopLoading();
                webView.destroy();
            } catch (Throwable ignored) {
            }
            webView = null;
        }
        super.onDestroy();
    }
}
