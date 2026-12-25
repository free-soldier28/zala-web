package ru.zalaweb.tv.core;

import java.net.InetAddress;
import java.net.UnknownHostException;

/** Политика адресов клиентов локального управления. */
public class ClientAddressPolicyTest {
    public static void main(String[] args) throws Exception {
        // частные IPv4 — так выглядит аддон Home Assistant в локальной сети
        allowed("192.168.1.21");
        allowed("10.0.0.5");
        allowed("172.16.3.7");
        allowed("172.31.255.254");

        // loopback: adb forward / приложения на самом телевизоре
        allowed("127.0.0.1");
        allowed("::1");

        // link-local за пределы своего сегмента не маршрутизируется
        allowed("169.254.10.10");
        allowed("fe80::1");

        // локальные IPv6: уникальные (fc00::/7) и site-local
        allowed("fc00::1");
        allowed("fd12:3456::abcd");
        allowed("fec0::1");

        // глобальные адреса отклоняются
        denied("8.8.8.8");
        denied("1.1.1.1");
        denied("93.184.216.34");
        // соседние с частными диапазонами
        denied("172.15.0.1");
        denied("172.32.0.1");
        denied("192.169.0.1");
        denied("11.0.0.1");
        // CGNAT 100.64/10 — не локальная сеть
        denied("100.64.0.1");
        // глобальные IPv6
        denied("2001:4860:4860::8888");
        denied("2606:4700::1111");
        denied("2a00:1450:4001:81b::200e");

        // «любой» адрес — не клиент
        denied("0.0.0.0");
        denied("::");

        // IPv4-mapped IPv6 оценивается по вложенному IPv4-адресу
        Check.that(ClientAddressPolicy.isAllowed(mappedAddress(192, 168, 1, 21)), "IPv4-mapped частный адрес разрешён");
        Check.that(!ClientAddressPolicy.isAllowed(mappedAddress(8, 8, 8, 8)), "IPv4-mapped глобальный адрес отклонён");

        Check.that(!ClientAddressPolicy.isAllowed(null), "null не является разрешённым адресом");

        Check.done("ClientAddressPolicy");
    }

    private static void allowed(String ip) throws UnknownHostException {
        Check.that(ClientAddressPolicy.isAllowed(address(ip)), ip + " должен быть разрешён");
    }

    private static void denied(String ip) throws UnknownHostException {
        Check.that(!ClientAddressPolicy.isAllowed(address(ip)), ip + " должен быть отклонён");
    }

    /** Литеральный IP — DNS не спрашивается. */
    private static InetAddress address(String ip) throws UnknownHostException {
        return InetAddress.getByName(ip);
    }

    /** IPv4-адрес в виде 16-байтового IPv6 ::ffff:a.b.c.d. */
    private static InetAddress mappedAddress(int a, int b, int c, int d) throws UnknownHostException {
        return InetAddress.getByAddress(new byte[] {
                0, 0, 0, 0, 0, 0, 0, 0, 0, 0, (byte) 0xFF, (byte) 0xFF, (byte) a, (byte) b, (byte) c, (byte) d });
    }
}
