package ru.zalaweb.tv;

import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import ru.zalaweb.tv.core.BoundedExecutor;
import ru.zalaweb.tv.core.ClientAddressPolicy;
import ru.zalaweb.tv.core.PairingGuard;

/**
 * Локальный HTTP-сервер на телевизоре для аддона Home Assistant.
 *
 * Сопряжение:
 *   GET  /info    — информация для обнаружения (без секретов)
 *   POST /pair    — {code, token}: проверяет временный код с экрана ТВ и
 *                   сохраняет постоянный токен, сгенерированный аддоном
 * С управлением (Authorization: Bearer <постоянный токен>):
 *   GET  /state   — состояние, которое прислал веб-плеер
 *   GET  /catalog — список каналов
 *   POST /command — команда плееру (передаётся в страницу через JS-мост)
 *   POST /unpair  — забыть токен
 *
 * Входящие соединения принимаются только с локальной сети (см. ClientAddressPolicy);
 * порт 8788 (если занят — свободный, он сообщается в /info и UDP-ответе).
 */
public class LocalControlServer {
    private static final String TAG = "ZalaControl";
    private static final int DEFAULT_PORT = 8788;
    /** Одновременно обрабатывается не больше стольких соединений; лишние отклоняются. */
    private static final int MAX_WORKERS = 8;
    /** Сколько соединений ждут свободного обработчика, прежде чем новые начнут отклоняться. */
    private static final int MAX_QUEUE = 16;
    /** Пауза после ошибки accept, чтобы не крутиться вплотную (например, при исчерпании дескрипторов). */
    private static final long ACCEPT_RETRY_MS = 500L;
    private static final int MAX_BODY = 1024 * 1024;

    private final MainActivity activity;
    private final SharedPreferences prefs;
    private final String deviceId;
    private final String deviceName;

    private ServerSocket serverSocket;
    private Thread acceptThread;
    private volatile boolean running;
    private BoundedExecutor workers;

    private volatile int port;
    /** Срок действия и попытки кода сопряжения — в PairingGuard. */
    private final PairingGuard pairing = new PairingGuard();
    /** Пишется под synchronized(this), читается без блокировки (authorized, isPaired). */
    private volatile String controlToken;
    private volatile String stateJson = "{}";
    private volatile String catalogJson = "{\"channels\":[]}";

    public LocalControlServer(MainActivity activity) {
        this.activity = activity;
        this.prefs = activity.getSharedPreferences("zala_control", 0);
        String id = prefs.getString("device_id", null);
        if (id == null || id.isEmpty()) {
            id = UUID.randomUUID().toString();
            prefs.edit().putString("device_id", id).apply();
        }
        this.deviceId = id;
        String model = android.os.Build.MODEL;
        this.deviceName = (model == null || model.trim().isEmpty()) ? "ZALA TV" : model.trim();
        this.controlToken = prefs.getString("token", null);
    }

    public void start() {
        if (running) return;
        running = true;
        try {
            ServerSocket ss = new ServerSocket();
            ss.setReuseAddress(true);
            try {
                ss.bind(new InetSocketAddress(DEFAULT_PORT));
            } catch (IOException busy) {
                // порт занят — берём любой свободный, аддон узнает его из /info/UDP
                ss.close();
                ss = new ServerSocket(0);
            }
            serverSocket = ss;
            port = ss.getLocalPort();
        } catch (IOException e) {
            Log.w(TAG, "local control server failed to start: " + e.getMessage());
            running = false;
            return;
        }
        workers = new BoundedExecutor(MAX_WORKERS, MAX_QUEUE, "zala-control-conn");
        acceptThread = new Thread(new Runnable() {
            @Override public void run() { acceptLoop(); }
        }, "zala-control-http");
        acceptThread.setDaemon(true);
        acceptThread.start();
        Log.i(TAG, "local control server on port " + port);
    }

    public void stop() {
        running = false;
        try { if (serverSocket != null) serverSocket.close(); } catch (IOException ignored) { }
        if (acceptThread != null) acceptThread.interrupt();
        if (workers != null) workers.shutdownNow();
    }

    public int getPort() { return port; }
    public String getDeviceId() { return deviceId; }
    public String getDeviceName() { return deviceName; }

    public synchronized void setPairingCode(String code) {
        pairing.set(code, System.currentTimeMillis());
    }

    public synchronized void clearPairingCode() {
        pairing.clear();
    }

    public boolean isPairingActive() {
        return pairing.active(System.currentTimeMillis()) != null;
    }

    public synchronized boolean isPaired() {
        return controlToken != null && !controlToken.isEmpty();
    }

    public void setStateJson(String json) {
        if (json == null) return;
        try {
            new JSONObject(json);
            stateJson = json;
        } catch (Exception ignored) { }
    }

    public void setCatalogJson(String json) {
        if (json == null) return;
        try {
            new JSONObject(json);
            catalogJson = json;
        } catch (Exception ignored) { }
    }

    private void acceptLoop() {
        while (running) {
            final Socket socket;
            try {
                socket = serverSocket.accept();
            } catch (IOException e) {
                if (!running) break;
                // не крутиться вплотную на каждой ошибке accept
                pause(ACCEPT_RETRY_MS);
                continue;
            }
            // управление только из своей сети: глобальный адрес отклоняется,
            // его запрос даже не читается
            final boolean allowed = ClientAddressPolicy.isAllowed(socket.getInetAddress());
            final boolean accepted = workers.execute(new Runnable() {
                @Override public void run() {
                    try {
                        if (allowed) {
                            handleClient(socket);
                        } else {
                            respond(socket.getOutputStream(), 403, "Forbidden", "{\"ok\":false,\"error\":\"forbidden\"}");
                        }
                    } catch (IOException ignored) {
                    } finally {
                        try { socket.close(); } catch (IOException ignored) { }
                    }
                }
            });
            if (!accepted) {
                // все обработчики и очередь заняты: соединение закрываем без ответа,
                // аддон повторит запрос позже
                try { socket.close(); } catch (IOException ignored) { }
            }
        }
    }

    private static void pause(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void handleClient(Socket socket) {
        try {
            socket.setSoTimeout(5000);
            InputStream in = socket.getInputStream();
            OutputStream out = socket.getOutputStream();
            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) { respond(out, 400, "Bad Request", "{\"ok\":false}"); return; }
            String method = parts[0].toUpperCase(Locale.US);
            String path = parts[1];
            int qi = path.indexOf('?');
            if (qi >= 0) path = path.substring(0, qi);

            Map<String, String> headers = new HashMap<String, String>();
            String line;
            while ((line = readLine(in)) != null && !line.isEmpty()) {
                int idx = line.indexOf(':');
                if (idx > 0) {
                    headers.put(line.substring(0, idx).trim().toLowerCase(Locale.US), line.substring(idx + 1).trim());
                }
            }

            int contentLength = 0;
            String cl = headers.get("content-length");
            if (cl != null) {
                try { contentLength = Integer.parseInt(cl); } catch (NumberFormatException ignored) { }
            }
            if (contentLength < 0 || contentLength > MAX_BODY) {
                respond(out, 413, "Payload Too Large", "{\"ok\":false,\"error\":\"too_large\"}");
                return;
            }
            byte[] body = new byte[contentLength];
            int read = 0;
            while (read < contentLength) {
                int n = in.read(body, read, contentLength - read);
                if (n < 0) break;
                read += n;
            }
            String bodyText = new String(body, 0, read, StandardCharsets.UTF_8);

            if ("OPTIONS".equals(method)) {
                respond(out, 204, "No Content", "");
            } else if ("GET".equals(method) && "/info".equals(path)) {
                handleInfo(out);
            } else if ("POST".equals(method) && "/pair".equals(path)) {
                handlePair(out, bodyText);
            } else if ("GET".equals(method) && "/state".equals(path)) {
                if (!authorized(headers)) { unauthorized(out); return; }
                respond(out, 200, "OK", stateJson);
            } else if ("GET".equals(method) && "/catalog".equals(path)) {
                if (!authorized(headers)) { unauthorized(out); return; }
                respond(out, 200, "OK", catalogJson);
            } else if ("POST".equals(method) && "/command".equals(path)) {
                if (!authorized(headers)) { unauthorized(out); return; }
                handleCommand(out, bodyText);
            } else if ("POST".equals(method) && "/unpair".equals(path)) {
                if (!authorized(headers)) { unauthorized(out); return; }
                handleUnpair(out);
            } else {
                respond(out, 404, "Not Found", "{\"ok\":false,\"error\":\"not_found\"}");
            }
        } catch (Exception e) {
            Log.w(TAG, "request failed: " + e.getMessage());
        } finally {
            try { socket.close(); } catch (IOException ignored) { }
        }
    }

    private void handleInfo(OutputStream out) throws IOException {
        JSONObject o = new JSONObject();
        try {
            o.put("device", "zala-tv");
            o.put("api", 1);
            o.put("id", deviceId);
            o.put("name", deviceName);
            o.put("port", port);
            o.put("pairing", isPairingActive());
            o.put("paired", isPaired());
        } catch (Exception ignored) { }
        respond(out, 200, "OK", o.toString());
    }

    private void handlePair(OutputStream out, String bodyText) throws IOException {
        String code;
        String token;
        try {
            JSONObject req = new JSONObject(bodyText);
            code = req.optString("code", "").trim();
            token = req.optString("token", "");
        } catch (Exception e) {
            respond(out, 400, "Bad Request", "{\"ok\":false,\"error\":\"invalid_json\"}");
            return;
        }
        if (token.length() < 16) {
            respond(out, 400, "Bad Request", "{\"ok\":false,\"error\":\"invalid_token\"}");
            return;
        }
        synchronized (this) {
            PairingGuard.Result result = pairing.verify(code, System.currentTimeMillis());
            if (result == PairingGuard.Result.CLOSED) {
                respond(out, 409, "Conflict", "{\"ok\":false,\"error\":\"pairing_closed\"}");
                return;
            }
            if (result == PairingGuard.Result.EXHAUSTED) {
                respond(out, 403, "Forbidden", "{\"ok\":false,\"error\":\"too_many_attempts\"}");
                return;
            }
            if (result == PairingGuard.Result.MISMATCH) {
                respond(out, 403, "Forbidden", "{\"ok\":false,\"error\":\"invalid_code\"}");
                return;
            }
            // код верный и погашен — запоминаем постоянный токен
            controlToken = token;
            prefs.edit().putString("token", token).apply();
        }
        activity.notifyPaired();
        respond(out, 200, "OK", "{\"ok\":true}");
    }

    private void handleCommand(OutputStream out, String bodyText) throws IOException {
        String safe;
        try {
            JSONObject obj = new JSONObject(bodyText);
            if (!obj.has("action")) {
                respond(out, 400, "Bad Request", "{\"ok\":false,\"error\":\"invalid_command\"}");
                return;
            }
            safe = obj.toString();
        } catch (Exception e) {
            respond(out, 400, "Bad Request", "{\"ok\":false,\"error\":\"invalid_json\"}");
            return;
        }
        activity.dispatchCommandToPage(safe);
        respond(out, 200, "OK", "{\"ok\":true}");
    }

    private void handleUnpair(OutputStream out) throws IOException {
        synchronized (this) {
            controlToken = null;
            pairing.clear();
            prefs.edit().remove("token").apply();
        }
        activity.notifyUnpaired();
        respond(out, 200, "OK", "{\"ok\":true}");
    }

    private boolean authorized(Map<String, String> headers) {
        String token = controlToken;
        if (token == null || token.isEmpty()) return false;
        String auth = headers.get("authorization");
        if (auth == null) return false;
        String prefix = "bearer ";
        if (auth.length() <= prefix.length() || !auth.substring(0, prefix.length()).equalsIgnoreCase(prefix)) return false;
        String got = auth.substring(prefix.length()).trim();
        return PairingGuard.constantTimeEquals(token, got);
    }

    private void unauthorized(OutputStream out) throws IOException {
        respond(out, 401, "Unauthorized", "{\"ok\":false,\"error\":\"unauthorized\"}");
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') bos.write(c);
            if (bos.size() > 8192) break;
        }
        if (c == -1 && bos.size() == 0) return null;
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }

    private static String statusText(int status) {
        switch (status) {
            case 200: return "OK";
            case 204: return "No Content";
            case 400: return "Bad Request";
            case 401: return "Unauthorized";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 409: return "Conflict";
            case 413: return "Payload Too Large";
            default: return "Error";
        }
    }

    private static void respond(OutputStream out, int status, String reason, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        StringBuilder head = new StringBuilder();
        head.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n");
        head.append("Content-Type: application/json; charset=utf-8\r\n");
        head.append("Content-Length: ").append(bytes.length).append("\r\n");
        head.append("Cache-Control: no-store\r\n");
        head.append("Access-Control-Allow-Origin: *\r\n");
        head.append("Access-Control-Allow-Headers: Authorization, Content-Type\r\n");
        head.append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
        head.append("Connection: close\r\n\r\n");
        out.write(head.toString().getBytes(StandardCharsets.UTF_8));
        if (bytes.length > 0) out.write(bytes);
        out.flush();
    }
}
