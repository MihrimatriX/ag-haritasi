using AgHaritasi.Core.Readers;
using AgHaritasi.Core.Topology;

namespace AgHaritasi.Tests;

/// <summary>"Hangi cihaz neye bağlı" sorusunun kuralları.</summary>
public class BaglantiTestleri
{
    private const string ModemMac = "50:FF:20:3A:10:01", TekrarMac = "30:DE:4B:66:20:40";
    private static Device D(string id, DeviceKind kind = DeviceKind.Unknown, string? mac = null, double? ping = null, string? vendor = null) => new()
    {
        Id = id, Ip = "192.168.1." + (Math.Abs(id.GetHashCode(StringComparison.Ordinal)) % 250 + 2), Mac = mac, Kind = kind, Name = id, Vendor = vendor,
        IsGateway = id == "modem", IsSelf = id == "pc", Ping = ping is { } p ? new PingStats(p, p * 1.3, 0.1, 10, 10, 64) : null,
    };
    private static readonly Device Modem = D("modem", DeviceKind.Router, ModemMac), Pc = D("pc", DeviceKind.Computer, "04:42:1A:7C:22:10");
    private static readonly AdapterInfo Kablo = new() { Medium = Medium.Wired, LinkRateDown = 1000, LinkRateUp = 1000 };

    private static TopologyResult Kur(IEnumerable<Device> d, AdapterInfo? kart = null, RouterTable? tablo = null, Dictionary<string, AdapterInfo>? ajan = null, Dictionary<string, ManualLink>? elle = null) =>
        TopologyBuilder.Build(new() { Devices = [Modem, Pc, .. d], SelfAdapter = kart ?? Kablo, Tables = tablo is null ? [] : [tablo], AgentAdapters = ajan ?? [], Manual = elle ?? [] });
    private static Link Of(TopologyResult r, string id) => r.Links.Single(l => l.DeviceId == id);

    [Fact]
    public void Gecikmeden_cikan_ortam_yalnizca_tahmindir_ve_wifi_pc_de_hic_yapilmaz()
    {
        Device[] d = [D("nas", ping: 0.2), D("kutu", ping: 5), D("arada", ping: 1.1)];
        var r = Kur(d);
        Assert.Equal((Medium.Wired, Certainty.Guess), (Of(r, "nas").Medium, Of(r, "nas").MediumCertainty));
        Assert.Equal(Medium.Wifi, Of(r, "kutu").Medium);
        Assert.Equal(Medium.Unknown, Of(r, "arada").Medium);
        Assert.Contains("0,2 ms", Of(r, "nas").Reasons[0]);
        Assert.All(d, x => Assert.Equal(Medium.Unknown, Of(Kur(d, new() { Medium = Medium.Wifi }), x.Id).Medium));
    }

    [Fact]
    public void Modemin_tablosu_tahmini_ezer()
    {
        var tv = D("tv", DeviceKind.Tv, "8C:79:F5:10:AA:21", ping: 0.2);
        var r = Kur([tv], tablo: new("Modem", [new ClientRow { Mac = "8c-79-f5-10-aa-21", Medium = Medium.Wifi, Band = "5", RateDown = 433, SignalDbm = -60 }]));
        var l = Of(r, "tv");
        Assert.Equal((Medium.Wifi, "5", Certainty.Certain, Certainty.Certain, "modem", 433d), (l.Medium, l.Band, l.MediumCertainty, l.ParentCertainty, l.ParentId, l.LinkRateDown));
        Assert.Equal(["Modem böyle bildiriyor"], l.Reasons);
    }

    [Fact]
    public void Tabloda_ust_kutusu_yazan_cihaz_o_kutuya_baglanir_kutu_yoksa_uydurulmaz()
    {
        var tekrar = D("tekrar", DeviceKind.AccessPoint, TekrarMac); var kam = D("kam", mac: "C0:56:E3:11:22:33");
        var satir = new ClientRow { Mac = kam.Mac, Medium = Medium.Wifi, ParentMac = "30:DE:4B:66:20:42" };
        Assert.Equal("tekrar", Of(Kur([tekrar, kam], tablo: new("Modem", [satir])), "kam").ParentId);
        var l = Of(Kur([tekrar, kam], tablo: new("Modem", [satir with { ParentMac = "11:22:33:44:55:66" }])), "kam");
        Assert.Equal(("modem", Certainty.Guess), (l.ParentId, l.ParentCertainty));
        // Ağda başka kutu yoksa modeme bağlı olması tahminden fazlasıdır.
        Assert.Equal(("modem", Certainty.Strong), (Of(Kur([kam]), "kam").ParentId, Of(Kur([kam]), "kam").ParentCertainty));
    }

    [Fact]
    public void Ayni_mac_adresini_paylasanlar_tekrarlayicinin_arkasindadir()
    {
        var r = Kur([D("tekrar", DeviceKind.AccessPoint, TekrarMac, 4), D("kamera", DeviceKind.Camera, TekrarMac, 6)]);
        Assert.Equal(("tekrar", Certainty.Strong), (Of(r, "kamera").ParentId, Of(r, "kamera").ParentCertainty));
        Assert.Equal("modem", Of(r, "tekrar").ParentId);
    }

    [Fact]
    public void Programin_okudugu_yayin_adresi_kutuyu_bulur_bulamazsa_ayri_kutu_acar()
    {
        var lap = D("lap", DeviceKind.Computer);
        TopologyResult R(string bssid) => Kur([lap], ajan: new() { ["lap"] = new() { Medium = Medium.Wifi, Bssid = bssid, Band = "5", LinkRateDown = 866.7 } });
        Assert.Equal(("modem", Certainty.Certain), (Of(R("50:FF:20:3A:10:05"), "lap").ParentId, Of(R("50:FF:20:3A:10:05"), "lap").ParentCertainty));
        var yabanci = R("AA:BB:CC:10:20:30");
        Assert.Equal("ap:AA:BB:CC:10:20:30", Of(yabanci, "lap").ParentId);
        Assert.Equal("modem", Of(yabanci, "ap:AA:BB:CC:10:20:30").ParentId);
        Assert.Single(yabanci.Extras);
    }

    [Fact]
    public void Elle_verilen_baglanti_her_seyi_ezer_ve_donguye_girmez()
    {
        var ap = D("ap", DeviceKind.AccessPoint, TekrarMac); var tv = D("tv", DeviceKind.Tv, "8C:79:F5:10:AA:21");
        var tablo = new RouterTable("Modem", [new ClientRow { Mac = tv.Mac, Medium = Medium.Wired }]);
        var l = Of(Kur([ap, tv], tablo: tablo, elle: new() { ["tv"] = new("ap", Medium.Wifi, "2.4") }), "tv");
        Assert.Equal(("ap", Medium.Wifi, "2.4", Certainty.Manual), (l.ParentId, l.Medium, l.Band, l.ParentCertainty));
        var r = Kur([ap, tv], elle: new() { ["tv"] = new("ap", Medium.Wired, null), ["ap"] = new("tv", Medium.Wired, null) });
        Assert.All(r.Links, x => { var at = x; var n = 0; while (at.ParentId is { } p && p != "modem") { at = Of(r, p); Assert.True(++n < 5); } });
    }

    [Fact]
    public void Baska_kutu_varken_modeme_baglilik_varsayim_diye_yazilir()
    {
        Assert.Contains("modeme bağlı sayıldı", string.Join(' ', Of(Kur([D("x")]), "x").Reasons));
        Assert.Contains("okunamadı", string.Join(' ', Of(Kur([D("x"), D("ap", DeviceKind.AccessPoint, TekrarMac)]), "x").Reasons));
    }

    [Fact]
    public void Elle_degistirilen_baglanti_eski_port_hiz_ve_sinyali_temizler()
    {
        var tv = D("tv", DeviceKind.Tv, "8C:79:F5:10:AA:21");
        var tablo = new RouterTable("Modem", [new ClientRow { Mac = tv.Mac, Medium = Medium.Wired, Port = "LAN 3", RateDown = 100, RateUp = 100 }]);
        var wifi = Of(Kur([tv], tablo: tablo, elle: new() { ["tv"] = new("modem", Medium.Wifi, "5") }), "tv");
        Assert.Equal((Medium.Wifi, "5", Certainty.Manual), (wifi.Medium, wifi.Band, wifi.MediumCertainty));
        Assert.Null(wifi.Port);
        Assert.Null(wifi.LinkRateDown);
        Assert.Null(wifi.LinkRateUp);

        var tabloWifi = new RouterTable("Modem", [new ClientRow { Mac = tv.Mac, Medium = Medium.Wifi, Band = "5", SignalDbm = -58, Ssid = "Ev", RateDown = 866 }]);
        var bantsiz = Of(Kur([tv], tablo: tabloWifi, elle: new() { ["tv"] = new("modem", Medium.Wifi, null) }), "tv");
        Assert.Equal(Medium.Wifi, bantsiz.Medium);
        Assert.Null(bantsiz.Band);
        Assert.Null(bantsiz.SignalDbm);
        Assert.Null(bantsiz.Ssid);
        Assert.Null(bantsiz.LinkRateDown);
    }

    [Fact]
    public void Hub_eslesme_sayisi_cevrimici_cihazlari_ve_ip_yedegini_sayar()
    {
        var arka = D("tekrar/192.168.1.41", DeviceKind.Camera, TekrarMac) with { Ip = "192.168.1.41" };
        var kapali = D("kapali", DeviceKind.Phone, "AA:BB:CC:DD:EE:01") with { Online = false, Ip = "192.168.1.90" };
        var tablo = new RouterTable("Modem", [
            new ClientRow { Mac = ModemMac, Ip = Modem.Ip, Medium = Medium.Wired },
            new ClientRow { Mac = "C0:56:E3:11:22:33", Ip = "192.168.1.41", Medium = Medium.Wifi, Band = "2.4" },
            new ClientRow { Mac = kapali.Mac, Ip = kapali.Ip, Medium = Medium.Wifi },
            new ClientRow { Mac = Pc.Mac, Ip = Pc.Ip, Medium = Medium.Wired, Port = "LAN 1" },
        ]);
        Assert.Equal(2, AgHaritasi.App.Hub.HubCore.MatchedLocked(tablo, [Modem, Pc, arka, kapali]));
    }

    [Fact]
    public void Yerel_kartla_ayni_mac_adresini_paylasan_komsu_kimlik_cakismasi_yapmaz()
    {
        var net = new AgHaritasi.Core.Net.LocalNetwork("eth0", "eth0", System.Net.IPAddress.Parse("192.168.1.10"), 24, System.Net.IPAddress.Parse("192.168.1.1"), "04:42:1A:7C:22:10", false, 1000, 1);
        var found = new[]
        {
            new AgHaritasi.Core.Net.Neighbor(System.Net.IPAddress.Parse("192.168.1.1"), ModemMac, true),
            new AgHaritasi.Core.Net.Neighbor(System.Net.IPAddress.Parse("192.168.1.25"), "04:42:1A:7C:22:10", true),
        };
        var devices = Scanner.Build(net, new AdapterInfo(), found, new Dictionary<System.Net.IPAddress, PingStats>(), new Dictionary<System.Net.IPAddress, AgHaritasi.Core.Net.Hints>());
        Assert.Equal(devices.Count, devices.Select(x => x.Id).Distinct().Count());
        Assert.Contains(devices, d => d.IsSelf && d.Id == "04:42:1A:7C:22:10");
        Assert.Contains(devices, d => !d.IsSelf && d.Id == "04:42:1A:7C:22:10/192.168.1.25");
    }
}
