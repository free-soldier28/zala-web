package ru.zalaweb.tv;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Проверка обновлений APK через version.json в GitHub-релизе tv-apk
 * и загрузка/запуск системного установщика через DownloadManager.
 *
 * Тихая установка без подтверждения обычному приложению недоступна —
 * Android TV показывает стандартный экран установки обновления.
 */
public class UpdateManager {
    private static final String TAG = "ZalaUpdate";
    static final String VERSION_URL = "https://github.com/free-soldier28/zala-web/releases/download/tv-apk/version.json";
    static final String APK_URL = "https://github.com/free-soldier28/zala-web/releases/download/tv-apk/zala-web-tv.apk";
    private static final String ALLOWED_PREFIX = "https://github.com/free-soldier28/zala-web/releases/download/tv-apk/";

    private final MainActivity activity;
    private final AtomicBoolean checking = new AtomicBoolean(false);
    private volatile boolean destroyed = false;
    private volatile boolean downloading = false;

    public UpdateManager(MainActivity activity) {
        this.activity = activity;
    }

    public void destroy() {
        destroyed = true;
    }

    public String versionInfo() {
        JSONObject o = new JSONObject();
        try {
            o.put("versionCode", currentVersionCode());
            o.put("versionName", currentVersionName());
        } catch (Exception ignored) { }
        return o.toString();
    }

    private int currentVersionCode() {
        try {
            PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return info.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    private String currentVersionName() {
        try {
            PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return info.versionName == null ? "" : info.versionName;
        } catch (Exception e) {
            return "";
        }
    }

    public void check() {
        if (destroyed || !checking.compareAndSet(false, true)) return;
        Thread t = new Thread(new Runnable() {
            @Override public void run() {
                try {
                    checkSync();
                } catch (Exception e) {
                    Log.w(TAG, "update check failed: " + e.getMessage());
                    emitError("Не удалось проверить обновления");
                } finally {
                    checking.set(false);
                }
            }
        }, "zala-update-check");
        t.setDaemon(true);
        t.start();
    }

    private void checkSync() throws Exception {
        JSONObject current = new JSONObject();
        current.put("versionCode", currentVersionCode());
        current.put("versionName", currentVersionName());
        emitState("checking", current, null, null, null);

        JSONObject remote = fetchJson(VERSION_URL + "?ts=" + System.currentTimeMillis());
        int latestCode = remote.optInt("versionCode", 0);
        JSONObject latest = new JSONObject();
        latest.put("versionCode", latestCode);
        latest.put("versionName", remote.optString("versionName", ""));
        latest.put("commit", remote.optString("commit", ""));
        latest.put("builtAt", remote.optString("builtAt", ""));

        if (latestCode > currentVersionCode()) {
            String url = remote.optString("apkUrl", APK_URL);
            if (!url.startsWith(ALLOWED_PREFIX)) url = APK_URL;
            emitState("available", current, latest, url, null);
        } else {
            emitState("latest", current, latest, null, null);
        }
    }

    private static JSONObject fetchJson(String urlText) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlText);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", "ZalaWebTV");
            conn.setRequestProperty("Cache-Control", "no-cache");
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) throw new Exception("HTTP " + code);
            BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) sb.append(line);
            reader.close();
            return new JSONObject(sb.toString());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    public void installUpdate(String requestedUrl) {
        if (destroyed || downloading) return;
        String url = requestedUrl != null && requestedUrl.startsWith(ALLOWED_PREFIX) ? requestedUrl : APK_URL;
        if (url.contains("ts=") == false) {
            url += (url.contains("?") ? "&" : "?") + "ts=" + System.currentTimeMillis();
        }
        if (!canRequestPackageInstalls()) {
            emitState("permission", null, null, null, null);
            openInstallPermissionSettings();
            return;
        }
        downloading = true;
        try {
            DownloadManager dm = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) throw new Exception("DownloadManager недоступен");
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.setTitle("ZALA Web TV");
            req.setDescription("Загрузка обновления приложения");
            req.setMimeType("application/vnd.android.package-archive");
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            String name = "zala-web-tv-update-" + System.currentTimeMillis() + ".apk";
            req.setDestinationInExternalFilesDir(activity, Environment.DIRECTORY_DOWNLOADS, name);
            final long id = dm.enqueue(req);
            emitState("downloading", null, null, null, 0);
            startPolling(dm, id);
        } catch (Exception e) {
            downloading = false;
            Log.w(TAG, "download start failed: " + e.getMessage());
            emitError("Не удалось начать загрузку обновления");
        }
    }

    private void startPolling(final DownloadManager dm, final long id) {
        Thread t = new Thread(new Runnable() {
            @Override public void run() {
                int lastPercent = -1;
                try {
                    while (!destroyed) {
                        DownloadManager.Query q = new DownloadManager.Query().setFilterById(id);
                        Cursor c = dm.query(q);
                        if (c == null) break;
                        try {
                            if (!c.moveToFirst()) {
                                emitError("Загрузка обновления отменена");
                                return;
                            }
                            int status = c.getInt(c.getColumnIndex(DownloadManager.COLUMN_STATUS));
                            long done = c.getLong(c.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                            long total = c.getLong(c.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                            if (status == DownloadManager.STATUS_SUCCESSFUL) {
                                Uri uri = dm.getUriForDownloadedFile(id);
                                if (uri == null) {
                                    emitError("Не удалось получить файл обновления");
                                    return;
                                }
                                launchInstaller(uri);
                                return;
                            }
                            if (status == DownloadManager.STATUS_FAILED) {
                                emitError("Ошибка загрузки обновления");
                                return;
                            }
                            if (total > 0) {
                                int percent = (int) Math.max(0, Math.min(100, done * 100 / total));
                                if (percent != lastPercent) {
                                    lastPercent = percent;
                                    emitState("downloading", null, null, null, percent);
                                }
                            }
                        } finally {
                            c.close();
                        }
                        try { Thread.sleep(500); } catch (InterruptedException e) { break; }
                    }
                } finally {
                    downloading = false;
                }
            }
        }, "zala-update-poll");
        t.setDaemon(true);
        t.start();
    }

    private void launchInstaller(final Uri uri) {
        activity.runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(uri, "application/vnd.android.package-archive");
                    intent.setClipData(ClipData.newRawUri("", uri));
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(intent);
                    emitState("installing", null, null, null, null);
                } catch (Exception e) {
                    Log.w(TAG, "installer launch failed: " + e.getMessage());
                    emitError("Не удалось открыть установщик");
                }
            }
        });
    }

    private boolean canRequestPackageInstalls() {
        if (Build.VERSION.SDK_INT < 26) return true;
        try {
            Object result = activity.getPackageManager().getClass()
                    .getMethod("canRequestPackageInstalls")
                    .invoke(activity.getPackageManager());
            return Boolean.TRUE.equals(result);
        } catch (Exception e) {
            return true;
        }
    }

    private void openInstallPermissionSettings() {
        try {
            Intent intent = new Intent("android.settings.MANAGE_UNKNOWN_APP_SOURCES",
                    Uri.parse("package:" + activity.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
        } catch (Exception e) {
            Log.w(TAG, "cannot open install settings: " + e.getMessage());
        }
    }

    private void emitError(String message) {
        JSONObject o = new JSONObject();
        try {
            o.put("state", "error");
            o.put("error", message == null ? "Ошибка обновления" : message);
        } catch (Exception ignored) { }
        activity.runJs("window.__zalaUpdateStatus && window.__zalaUpdateStatus(" + o.toString() + ")");
    }

    private void emitState(String state, JSONObject current, JSONObject latest, String downloadUrl, Integer progress) {
        if (destroyed) return;
        JSONObject o = new JSONObject();
        try {
            o.put("state", state);
            if (current != null) o.put("current", current);
            if (latest != null) o.put("latest", latest);
            if (downloadUrl != null) {
                o.put("downloadUrl", downloadUrl + (downloadUrl.contains("?") ? "&" : "?") + "ts=" + System.currentTimeMillis());
            }
            if (progress != null) o.put("progress", progress);
        } catch (Exception ignored) { }
        activity.runJs("window.__zalaUpdateStatus && window.__zalaUpdateStatus(" + o.toString() + ")");
    }
}
