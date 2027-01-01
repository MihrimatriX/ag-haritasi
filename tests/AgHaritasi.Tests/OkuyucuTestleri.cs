using System.Net;
using System.Text.Json.Nodes;
using AgHaritasi.App.Agent;
using AgHaritasi.App.Hub;
using AgHaritasi.App;
using AgHaritasi.Core.Identify;
using AgHaritasi.Core.Net;
using AgHaritasi.Core.Readers;

namespace AgHaritasi.Tests;

public class OkuyucuTestleri
{
    [Fact]
    public void Yapistirilan_tablo_satir_satir()
    {
        var t = PastedTable.Parse("""
            Cihaz	IP Adresi	MAC Adresi	Arayüz	Sinyal	Hız
            Salon-TV	192.168.1.21	8C:79:F5:10:AA:21	LAN3		100 Mbps
            Galaxy	192.168.1.31	a2-5b-71-0e-44-31	5 GHz	-58 dBm	866 Mbps
            Priz	192.168.1.51	24:0A:C4:9B:61:0F	2.4GHz	-71 dBm	72/65 Mbps
            """);
        Assert.Equal(3, t.Rows.Count);
        Assert.Equal((Medium.Wired, "LAN 3", 100d, "192.168.1.21"), (t.Rows[0].Medium, t.Rows[0].Port, t.Rows[0].RateDown, t.Rows[0].Ip));
        Assert.Equal(("A2:5B:71:0E:44:31", Medium.Wifi, "5", -58), (t.Rows[1].Mac, t.Rows[1].Medium, t.Rows[1].Band, t.Rows[1].SignalDbm));
        Assert.Equal(("2.4", 65d), (t.Rows[2].Band, t.Rows[2].RateDown));
    }

    [Fact]
    public void Yapistirilan_kart_listesinde_bilgi_komsu_cihaza_kaymaz()
    {
        var t = PastedTable.Parse("""
            iPad
            192.168.1.32
            F0:EE:7A:11:22:33
            SSID-1 2.4 GHz
            Salon TV
            192.168.1.21
            8C:79:F5:10:AA:21
            Ethernet
            Bilinmeyen
            192.168.1.77
            AC:DE:48:00:11:22
            """);
        Assert.Equal([Medium.Wifi, Medium.Wired, Medium.Unknown], t.Rows.Select(r => r.Medium));
        Assert.Equal(["192.168.1.32", "192.168.1.21", "192.168.1.77"], t.Rows.Select(r => r.Ip));
    }

    [Fact]
    public void Yapistirilan_metinde_cihaz_yoksa_bos_doner()
    {
        Assert.Empty(PastedTable.Parse("").Rows);
        Assert.Empty(PastedTable.Parse("Hoş geldiniz\nAğ geçidi 255.255.255.0 0.0.0.0").Rows);
        Assert.Equal(Medium.Wired, Assert.Single(PastedTable.Parse("192.168.1.21 LAN3").Rows).Medium);
        var karisik = PastedTable.Parse("TV 192.168.1.21 8C:79:F5:10:AA:21 LAN3\nYazıcı 192.168.1.50 LAN2").Rows;
        Assert.Equal(["192.168.1.21", "192.168.1.50"], karisik.Select(r => r.Ip));
        Assert.Equal("LAN 2", karisik[1].Port);
    }

    [Theory]
    [InlineData("LAN1", Medium.Wired, null, "LAN 1")]
    [InlineData("Wi-Fi 5G", Medium.Wifi, "5", null)]
    [InlineData("WLAN 2,4 GHz", Medium.Wifi, "2.4", null)]
    [InlineData("6 GHz", Medium.Wifi, "6", null)]
    [InlineData("Kablosuz", Medium.Wifi, null, null)]
    [InlineData("PLANET", Medium.Unknown, null, null)]
    public void Ortam_sozcukleri(string metin, Medium m, string? band, string? port) => Assert.Equal((m, band, port), PastedTable.MediumOf(metin));

    [Fact]
    public void Keenetic_girisi_parolayi_ozetler()
    {
        // md5("admin:Keenetic Hopper:deneme123") ve sha256(challenge + md5) Python hashlib ile ayrıca hesaplandı.
        Assert.Equal(Beklenen.Keenetic, KeeneticReader.Answer("admin", "Keenetic Hopper", "deneme123", "QWERTYUIOP"));
    }

    [Fact]
    public void Keenetic_listesi()
    {
        var hosts = JsonNode.Parse("""
            {"host":[
              {"mac":"8c:79:f5:10:aa:21","ip":"192.168.1.21","name":"Salon TV","active":true,"link":"up","port":"3","speed":"100"},
              {"mac":"a2:5b:71:0e:44:31","ip":"192.168.1.31","hostname":"Galaxy","active":true,"ap":"WifiMaster1/AccessPoint0","ssid":"Ev","txrate":866,"rssi":-58},
              {"mac":"c0:56:e3:11:22:33","ip":"192.168.1.41","active":true,"ap":"WifiMaster0/AccessPoint0","via":"30:de:4b:66:20:40"},
              {"mac":"00:11:22:33:44:55","ip":"192.168.1.99","active":false,"link":"down"},
              {"ip":"192.168.1.98"}]}
            """);
        var t = KeeneticReader.Map(hosts, JsonNode.Parse("""{"WifiMaster0":{"band":"2.4"},"WifiMaster1":{"band":"5"}}"""), "Hopper");
        Assert.Equal(3, t.Rows.Count);
        Assert.Equal((Medium.Wired, "LAN 3", 100d), (t.Rows[0].Medium, t.Rows[0].Port, t.Rows[0].RateDown));
        Assert.Equal((Medium.Wifi, "5", 866d, -58), (t.Rows[1].Medium, t.Rows[1].Band, t.Rows[1].RateDown, t.Rows[1].SignalDbm));
        Assert.Null(t.Rows[1].RateUp);
        Assert.Equal(("2.4", "30:de:4b:66:20:40"), (t.Rows[2].Band, t.Rows[2].ParentMac));
        Assert.Empty(KeeneticReader.Map(null, null, null).Rows);
    }

    [Fact]
    public void Fritzbox_satiri()
    {
        Dictionary<string, string> E(string tur, string acik = "1") => new() { ["NewMACAddress"] = "8C:79:F5:10:AA:21", ["NewIPAddress"] = "192.168.178.21", ["NewInterfaceType"] = tur, ["NewActive"] = acik };
        Assert.Equal(Medium.Wired, FritzBoxReader.Row(E("Ethernet"))!.Medium);
        Assert.Equal(Medium.Wifi, FritzBoxReader.Row(E("802.11"))!.Medium);
        Assert.Equal(Medium.Unknown, FritzBoxReader.Row(E(""))!.Medium);
        Assert.Null(FritzBoxReader.Row(E("Ethernet", "0")));
    }

    [Fact]
    public void Modem_okuyucusu_ipucundan_secilir()
    {
        var modem = new Device { Id = "m", Ip = "192.168.1.1", IsGateway = true, Vendor = "Keenetic" };
        Assert.Equal("keenetic", RouterReaders.For(modem, null)?.Id);
        Assert.Equal("fritzbox", RouterReaders.For(modem with { Vendor = "AVM" }, null)?.Id);
        Assert.Null(RouterReaders.For(modem with { Vendor = "Zyxel" }, new Hints { HttpTitle = "VMG3312" }));
    }

    [Fact]
    public void Linux_wifi_bilgisi()
    {
        var a = Adapter.ParseIw(new AdapterInfo { Medium = Medium.Wifi }, """
            Connected to 50:ff:20:3a:10:05 (on wlan0)
            	SSID: Ev Ağı
            	freq: 5180
            	signal: -52 dBm
            	rx bitrate: 866.7 MBit/s VHT-MCS 9
            	tx bitrate: 780.0 MBit/s
            """);
        Assert.Equal(("50:FF:20:3A:10:05", "Ev Ağı", "5", -52, 866.7, 780d), (a.Bssid, a.Ssid, a.Band, a.SignalDbm, a.LinkRateDown, a.LinkRateUp));
        Assert.Null(Adapter.ParseIw(new AdapterInfo(), "Not connected.").Bssid);
    }

    [Fact]
    public void Kartin_en_yeni_wifi_nesli_bulunur()
    {
        Assert.Equal(5, Adapter.Generation([8, 7, 4]));
        Assert.Equal(6, Adapter.Generation([4, 6, 7, 8, 10]));
        Assert.Null(Adapter.Generation([4, 6]));
        Assert.Equal(("5", null, null, null), (Adapter.BandFromRate(5, 585), Adapter.BandFromRate(5, 300), Adapter.BandFromRate(6, 1200), Adapter.BandFromRate(null, 866)));
    }

    [Theory]
    [InlineData("8c-79-f5-10-aa-21", "8C:79:F5:10:AA:21")]
    [InlineData("8C79F510AA21", "8C:79:F5:10:AA:21")]
    [InlineData("00:00:00:00:00:00", null)]
    [InlineData("8C:79:F5:10:AA", null)]
    [InlineData("merhaba", null)]
    public void Mac_yazimi(string gelen, string? beklenen) => Assert.Equal(beklenen, MacAddress.Normalize(gelen));

    [Fact]
    public void Ayni_kutu_ve_rastgele_adres()
    {
        Assert.True(MacAddress.SameBox("50:FF:20:3A:10:01", "52:FF:20:3A:10:05"));
        Assert.False(MacAddress.SameBox("50:FF:20:3A:10:01", "50:FF:20:3B:10:01"));
        Assert.True(MacAddress.IsRandom("A2:5B:71:0E:44:31"));
        Assert.False(MacAddress.IsRandom("8C:79:F5:10:AA:21"));
        Assert.Equal("Samsung", Vendors.Lookup("8C:79:F5:10:AA:21"));
        Assert.Null(Vendors.Lookup("A2:5B:71:0E:44:31"));
    }

    [Theory]
    [InlineData("EPSON-L3250", null, DeviceKind.Printer)]
    [InlineData("RE450", "TP-Link", DeviceKind.AccessPoint)]
    [InlineData("iPad", null, DeviceKind.Tablet)]
    [InlineData("Galaxy-S24", null, DeviceKind.Phone)]
    [InlineData("LAPTOP-7QK2", null, DeviceKind.Computer)]
    [InlineData("DiskStation", "Synology", DeviceKind.Storage)]
    [InlineData(null, "Espressif", DeviceKind.SmartHome)]
    [InlineData(null, "Zyxel", DeviceKind.Unknown)]
    public void Cihaz_turu(string? ad, string? uretici, DeviceKind tur) => Assert.Equal(tur, Classifier.KindOf(new Hints(), uretici, false, false, ad, 64).Kind);

    [Theory]
    [InlineData("192.168.1.103", null)]
    [InlineData("192.168.1.103.lan", null)]
    [InlineData("salon-tv.lan", "salon-tv")]
    [InlineData("Galaxy-S24.local", "Galaxy-S24")]
    [InlineData("3dprinter.home", "3dprinter")]
    public void Adres_ad_sayilmaz(string gelen, string? beklenen) => Assert.Equal(beklenen, Discovery.HostOf(gelen));

    [Fact]
    public void Ise_yaramayan_ad_yerine_model_kalir()
    {
        var h = new Hints { UpnpName = "UPNP IGD", DnsName = "hgw", UpnpMaker = "ZTE", UpnpModel = "H3600P V9.0" };
        Assert.Null(Classifier.NameOf(h).Name);
        Assert.Equal("ZTE H3600P V9.0", Classifier.ModelOf(h));
        Assert.Null(Classifier.NameOf(new Hints { MdnsName = "0E4872000000" }).Name);
        Assert.Equal("Salon TV", Classifier.NameOf(new Hints { UpnpName = "Salon TV" }).Name);
        Assert.Equal("EPSON-L3250", Classifier.NameOf(new Hints { DnsName = "unknown", MdnsName = "EPSON-L3250" }).Name);
    }

    [Fact]
    public void Dns_iletisi_gidip_gelir_bozuk_ileti_dusurmez()
    {
        var q = DnsMessage.Query(7, [("_googlecast._tcp.local", DnsMessage.Ptr)], recursion: false);
        Assert.Empty(DnsMessage.Parse(q));
        // Elle yazılmış yanıt: 21.1.168.192.in-addr.arpa PTR salon-tv.lan (adı sıkıştırmalı gösterimle).
        byte[] r = [0, 7, 0x84, 0, 0, 0, 0, 1, 0, 0, 0, 0,
            2, (byte)'2', (byte)'1', 1, (byte)'1', 3, (byte)'1', (byte)'6', (byte)'8', 3, (byte)'1', (byte)'9', (byte)'2', 7, .. "in-addr"u8, 4, .. "arpa"u8, 0,
            0, 12, 0, 1, 0, 0, 0, 60, 0, 14, 8, .. "salon-tv"u8, 3, .. "lan"u8, 0];
        Assert.Equal("salon-tv.lan", Assert.Single(DnsMessage.Parse(r)).Target);
        for (var n = 0; n < r.Length; n++) _ = DnsMessage.Parse(r.AsSpan(0, n));
        var rnd = new Random(1);
        for (var i = 0; i < 2000; i++) { var b = new byte[rnd.Next(1, 200)]; rnd.NextBytes(b); _ = DnsMessage.Parse(b); _ = Discovery.ParseNetBios(b); }
        // Kendini gösteren sıkıştırma göstericisi sonsuz döngüye sokmamalı.
        _ = DnsMessage.Parse([0, 1, 0x84, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0xC0, 12, 0, 12, 0, 1, 0, 0, 0, 0, 0, 2, 0xC0, 12]);
    }

    [Theory]
    [InlineData("AgHaritasi-katil-192.168.1.10-8790.exe", "http://192.168.1.10:8790/")]
    [InlineData(@"C:\Users\a\Downloads\AgHaritasi-katil-10.0.0.5-8791 (1).exe", "http://10.0.0.5:8791/")]
    [InlineData("AgHaritasi.exe", null)]
    [InlineData("AgHaritasi-katil-8.8.8.8-80.exe", null)]
    public void Dosya_adindan_yalnizca_ev_agi_adresi_cikar(string ad, string? adres) => Assert.Equal(adres, AgentProgram.HubFromFileName(ad)?.ToString());

    [Fact]
    public void Tarayicilarin_gizli_adi_gercek_yerel_adresle_degisir()
    {
        var s = Relay.Rewrite(new RtcSignal(1, null, null, "candidate:1 1 udp 2113937151 3f2a9c10-1b2c-4d5e-8f90-a1b2c3d4e5f6.local 51234 typ host", null), IPAddress.Parse("192.168.1.31"));
        Assert.Equal("candidate:1 1 udp 2113937151 192.168.1.31 51234 typ host", s.Candidate);
    }

    [Fact]
    public void Tarayici_kimligi()
    {
        var tel = UserAgents.Read(new PeerHello { Kind = PeerKind.Browser, UserAgent = "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36" });
        Assert.Equal((DeviceKind.Phone, "SM-S921B"), tel);
        Assert.Equal("Android telefon", UserAgents.Read(new PeerHello { Kind = PeerKind.Browser, UserAgent = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Mobile" }).Name);
        Assert.Equal(DeviceKind.Tv, UserAgents.Read(new PeerHello { Kind = PeerKind.Browser, UserAgent = "Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0)" }).Kind);
    }

    [Fact]
    public void Ag_adresleri()
    {
        Assert.True(Ipv4.IsPrivate(IPAddress.Parse("172.20.1.1")));
        Assert.False(Ipv4.IsPrivate(IPAddress.Parse("172.40.1.1")));
        var net = new LocalNetwork("x", "eth", IPAddress.Parse("192.168.1.10"), 24, IPAddress.Parse("192.168.1.1"), null, false, 1000, 1);
        Assert.Equal("192.168.1.0/24", net.Cidr);
        Assert.Equal(254, net.Hosts().Count);
        Assert.Equal(254, (net with { PrefixLength = 16 }).Hosts().Count); // büyük ağda yalnızca kendi 256 adresi
        Assert.False(net.Contains(IPAddress.Parse("192.168.2.5")));
        Assert.Equal(0u, Ipv4.Mask(0));
        Assert.Equal(0u, Ipv4.Mask(-5));
        Assert.Equal(uint.MaxValue, Ipv4.Mask(32));
        Assert.Equal(uint.MaxValue, Ipv4.Mask(40));
    }

    [Fact]
    public void Yapistirilan_listede_cihaz_adindaki_5g_ve_gecersiz_mac_yaniltmaz()
    {
        var t = PastedTable.Parse("""
            Galaxy-A54-5G	192.168.1.35	AA:BB:CC:DD:EE:11	2.4 GHz	-65 dBm
            Galaxy-S24-5G	192.168.1.36	AA:BB:CC:DD:EE:22	LAN 1	1000 Mbps
            Pixel-8	192.168.1.37	AA:BB:CC:DD:EE:33	Wi-Fi 6G	-54 dBm
            Yayin	192.168.1.255	ff:ff:ff:ff:ff:ff	LAN 2
            Bos	192.168.1.99	00-00-00-00-00-00	5 GHz
            """);
        Assert.Equal(3, t.Rows.Count);
        Assert.Equal((Medium.Wifi, "2.4"), (t.Rows[0].Medium, t.Rows[0].Band));
        Assert.Equal((Medium.Wired, "LAN 1", 1000d), (t.Rows[1].Medium, t.Rows[1].Port, t.Rows[1].RateDown));
        Assert.Equal((Medium.Wifi, "6", -54), (t.Rows[2].Medium, t.Rows[2].Band, t.Rows[2].SignalDbm));
    }
}
