package ru.zalaweb.tv.core;

/** Разбор списка разрешённых хостов и адресов для навигации в WebView. */
public class HostAllowlistTest {
    public static void main(String[] args) {
        // стартовый адрес сам попадает в список — иначе обёртка не открыла бы приложение
        HostAllowlist app = AppConfig.navigationAllowlist();
        Check.that(app.isAllowed(AppConfig.DEFAULT_URL), "стартовый адрес разрешён");
        Check.equal("free-soldier28.github.io", HostAllowlist.hostOf(AppConfig.DEFAULT_URL), "хост стартового адреса");
        Check.that(app.size() > 0, "список хостов не пуст");

        // список с пробелами, регистром и пустыми элементами
        HostAllowlist list = new HostAllowlist(" A.example.com , b.Example.com ,,c.example.com,");
        Check.equal(3, list.size(), "пустые элементы пропускаются");
        Check.that(list.contains("a.EXAMPLE.com"), "хосты сравниваются без учёта регистра");
        Check.that(!list.contains("example.com"), "родительский домен в список не входит");

        // адреса на разрешённом хосте
        Check.that(list.isAllowed("https://a.example.com/"), "https без пути");
        Check.that(list.isAllowed("http://a.example.com:5181/"), "http с портом");
        Check.that(list.isAllowed("https://A.Example.COM/zala-web/?control=x&token=y#/epg"), "путь, query и hash");
        Check.that(list.isAllowed("HTTPS://a.example.com/"), "схема без учёта регистра");
        Check.that(list.isAllowed(" https://a.example.com/ "), "пробелы по краям не мешают");
        Check.that(list.isAllowed("https://a.example.com/Проверка передачи?x=а б"), "незакодированные кириллица и пробелы");

        // чужие хосты
        Check.that(!list.isAllowed("https://evil.com/"), "чужой хост запрещён");
        Check.that(!list.isAllowed("https://evil.com/a.example.com/"), "хост в пути не считается");
        Check.that(!list.isAllowed("https://a.example.com.evil.com/"), "хост-суффикс не считается");
        Check.that(!list.isAllowed("https://x.a.example.com/"), "поддомен не входит в список");
        Check.that(!list.isAllowed("https://a.example.com@evil.com/"), "userinfo до @ не является хостом");
        Check.that(!list.isAllowed("https://user:pass@a.example.com@evil.com/"), "последний @ отделяет хост");
        Check.that(!list.isAllowed("https://evil.com/#https://a.example.com/"), "адрес в hash не считается");

        // схемы: только http(s); about:blank — пустая страница WebView
        Check.that(!list.isAllowed("javascript:alert(1)"), "javascript: запрещён");
        Check.that(!list.isAllowed("file:///sdcard/page.html"), "file: запрещён");
        Check.that(!list.isAllowed("data:text/html,<script>alert(1)</script>"), "data: запрещён");
        Check.that(!list.isAllowed("intent://x"), "intent: запрещён");
        Check.that(!list.isAllowed("about:srcdoc"), "about:srcdoc запрещён");
        Check.that(list.isAllowed("about:blank"), "about:blank разрешён");
        Check.that(!list.isAllowed("a.example.com"), "адрес без схемы не открывается");
        Check.that(!list.isAllowed(""), "пустой адрес не открывается");
        Check.that(!list.isAllowed(null), "null не открывается");

        // разбор хоста
        Check.equal("a.example.com", HostAllowlist.hostOf("https://a.example.com:443/x?y#z"), "хост с портом");
        Check.equal(null, HostAllowlist.hostOf("https://"), "адрес без хоста");
        Check.equal(null, HostAllowlist.hostOf("https:///path"), "пустой authority");
        Check.equal(null, HostAllowlist.hostOf("notaurl"), "нет схемы");
        Check.equal(null, HostAllowlist.hostOf(null), "null");
        Check.equal(null, HostAllowlist.schemeOf("notaurl"), "схема отсутствует");
        Check.equal("https", HostAllowlist.schemeOf("HTTPS://x"), "схема в нижнем регистре");

        // IPv6-литералы и добавление хостов
        HostAllowlist local = new HostAllowlist(null);
        Check.equal(0, local.size(), "null-список пуст");
        local.add("[::1]");
        local.add("[fe80::1%wlan0]");
        Check.that(local.isAllowed("http://[::1]:8080/"), "IPv6-литерал в списке");
        Check.that(local.isAllowed("http://[fe80::1%wlan0]:8080/"), "IPv6 с зоной");
        Check.that(!local.isAllowed("http://[fe80::2%wlan0]:8080/"), "другой link-local адрес запрещён");
        Check.equal(null, HostAllowlist.hostOf("http://[::1:8080/"), "незакрытая скобка IPv6");
        Check.that(!local.isAllowed("http://[2001:db8::1]/"), "другой IPv6-адрес запрещён");

        Check.done("HostAllowlist");
    }
}
