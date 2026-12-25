package ru.zalaweb.tv.core;

import java.net.InetAddress;
import java.net.UnknownHostException;

/**
 * Политика адресов клиентов локального управления (HTTP-сервер и UDP-обнаружение):
 * принимать только свою сеть — loopback, частные IPv4 (RFC 1918) и локальные IPv6.
 * Клиент с глобальным адресом (внешний IPv6-интерфейс, проброс порта) отклоняется,
 * запрос не читается: мост управления не должен быть доступен извне.
 *
 * Сервер слушает все интерфейсы (адрес телевизора в сети заранее не известен),
 * поэтому фильтрация идёт по адресу клиента.
 *
 * Без Android-зависимостей — проверяется JDK-тестом (android/test).
 */
public final class ClientAddressPolicy {
    private ClientAddressPolicy() { }

    /** Разрешён ли адрес клиента: loopback или локальная сеть. */
    public static boolean isAllowed(InetAddress address) {
        return address != null && isLan(address);
    }

    private static boolean isLan(InetAddress address) {
        if (address.isLoopbackAddress()) return true;
        if (address.isSiteLocalAddress()) return true;
        // link-local (169.254.0.0/16, fe80::/10) за пределы своего сегмента не маршрутизируется
        if (address.isLinkLocalAddress()) return true;
        byte[] b = address.getAddress();
        if (b == null || b.length != 16) return false;
        // IPv4-mapped (::ffff:a.b.c.d): так IPv4-клиент выглядит на двустековом сокете
        if (isIpv4Mapped(b)) {
            try {
                return isLan(InetAddress.getByAddress(new byte[] { b[12], b[13], b[14], b[15] }));
            } catch (UnknownHostException e) {
                return false;
            }
        }
        // уникальные локальные адреса IPv6 fc00::/7 — аналог частных IPv4
        return (b[0] & 0xFE) == 0xFC;
    }

    private static boolean isIpv4Mapped(byte[] b) {
        for (int i = 0; i < 10; i++) {
            if (b[i] != 0) return false;
        }
        return b[10] == (byte) 0xFF && b[11] == (byte) 0xFF;
    }
}
