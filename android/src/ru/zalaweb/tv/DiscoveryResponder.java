package ru.zalaweb.tv;

import org.json.JSONObject;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

import ru.zalaweb.tv.core.ClientAddressPolicy;

/**
 * Отвечает на UDP-поиск аддона (порт 8789, пакет ZALA_DISCOVER_V1)
 * информацией о телевизоре и порте локального управления.
 *
 * Сокет слушает все интерфейсы (broadcast), но ответ уходит только клиенту
 * из своей сети (ClientAddressPolicy): глобальный адрес не должен узнать
 * о телевизоре и порте управления.
 */
public class DiscoveryResponder {
    public static final int PORT = 8789;
    private static final String DISCOVER_MESSAGE = "ZALA_DISCOVER_V1";
    /** Пауза после ошибки в цикле приёма, чтобы не крутиться вплотную. */
    private static final long RETRY_MS = 500L;

    private final LocalControlServer server;
    private volatile boolean running;
    private DatagramSocket socket;
    private Thread thread;

    public DiscoveryResponder(LocalControlServer server) {
        this.server = server;
    }

    public void start() {
        if (running) return;
        running = true;
        thread = new Thread(new Runnable() {
            @Override public void run() { loop(); }
        }, "zala-control-discovery");
        thread.setDaemon(true);
        thread.start();
    }

    public void stop() {
        running = false;
        try { if (socket != null) socket.close(); } catch (Exception ignored) { }
        if (thread != null) thread.interrupt();
    }

    private void loop() {
        try {
            socket = new DatagramSocket(null);
            socket.setReuseAddress(true);
            socket.bind(new InetSocketAddress(PORT));
        } catch (Exception e) {
            return; // порт занят или сеть недоступна — обнаружение просто не работает
        }
        byte[] buf = new byte[1024];
        while (running) {
            try {
                DatagramPacket packet = new DatagramPacket(buf, buf.length);
                socket.receive(packet);
                String msg = new String(packet.getData(), packet.getOffset(), packet.getLength(), StandardCharsets.UTF_8).trim();
                if (!DISCOVER_MESSAGE.equals(msg)) continue;
                if (!ClientAddressPolicy.isAllowed(packet.getAddress())) continue;
                JSONObject o = new JSONObject();
                o.put("device", "zala-tv");
                o.put("id", server.getDeviceId());
                o.put("name", server.getDeviceName());
                o.put("port", server.getPort());
                o.put("pairing", server.isPairingActive());
                o.put("paired", server.isPaired());
                byte[] resp = o.toString().getBytes(StandardCharsets.UTF_8);
                socket.send(new DatagramPacket(resp, resp.length, packet.getAddress(), packet.getPort()));
            } catch (Exception e) {
                if (!running) break;
                try {
                    Thread.sleep(RETRY_MS);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }
        try { socket.close(); } catch (Exception ignored) { }
    }
}
