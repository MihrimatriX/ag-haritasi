using System.Net;
using AgHaritasi.App.Hub;
using AgHaritasi.Core.Measure;
using AgHaritasi.Core.Topology;

namespace AgHaritasi.Tests;

/// <summary>Haritada görünen hızların kuralları: hiçbir sayı ölçülmeden çıkmaz, alt sınır kesin hız gibi gösterilmez.</summary>
public class HizTestleri
{
    private static Link L(string id, string parent, Medium m = Medium.Wired) => new() { DeviceId = id, ParentId = parent, Medium = m };
    private static Measurement M(string from, string to, double fwd, double back, MeasureMethod how = MeasureMethod.Tcp, string? error = null) =>
        new() { Id = $"{from}>{to}:{how}", FromId = from, ToId = to, ForwardMbps = fwd, BackwardMbps = back, Method = how, Error = error };
    private static LinkSpeed? Of(IReadOnlyList<LinkSpeed> all, string id) => all.FirstOrDefault(s => s.DeviceId == id);

    [Fact]
    public void Kablolu_pc_uzerinden_olculen_telefonun_hizi_kesindir()
    {
        var s = ProvenSpeed.Compute([L("pc", "modem"), L("tel", "modem", Medium.Wifi)],
            [M("pc", "modem", 920, 920, MeasureMethod.PingLoad), M("pc", "tel", 187, 174, MeasureMethod.Browser)]);
        Assert.Equal((187, 174, true, true), (Of(s, "tel")!.Down, Of(s, "tel")!.Up, Of(s, "tel")!.DownExact, Of(s, "tel")!.UpExact));
        Assert.Equal((920, false), (Of(s, "pc")!.Down, Of(s, "pc")!.DownExact));
    }

    [Fact]
    public void Hic_olculmeyen_baglantinin_hizi_yoktur()
    {
        var s = ProvenSpeed.Compute([L("pc", "modem"), L("yazici", "modem")], [M("pc", "modem", 900, 900, MeasureMethod.PingLoad)]);
        Assert.Null(Of(s, "yazici"));
        Assert.Empty(ProvenSpeed.Compute([L("pc", "modem"), L("tel", "modem")], [M("pc", "tel", 0, 0, error: "yanıt yok")]));
    }

    [Fact]
    public void Iki_wifi_cihaz_arasindaki_olcum_ikisi_icin_de_alt_sinirdir()
    {
        var s = ProvenSpeed.Compute([L("lap", "modem", Medium.Wifi), L("tel", "modem", Medium.Wifi)], [M("lap", "tel", 120, 115)]);
        Assert.All(s, x => Assert.False(x.DownExact || x.UpExact));
        Assert.Equal((120, 115), (Of(s, "tel")!.Down, Of(s, "tel")!.Up));
        Assert.Equal((115, 120), (Of(s, "lap")!.Down, Of(s, "lap")!.Up));
    }

    [Fact]
    public void Ping_ve_tarayicidan_tarayiciya_olcum_hicbir_zaman_kesin_sayilmaz()
    {
        foreach (var how in new[] { MeasureMethod.PingLoad, MeasureMethod.WebRtc })
        {
            var s = ProvenSpeed.Compute([L("pc", "modem"), L("tv", "modem")], [M("pc", "modem", 920, 920), M("pc", "tv", 92, 92, how)]);
            Assert.False(Of(s, "tv")!.DownExact);
        }
    }

    [Fact]
    public void Tekrarlayicinin_arkasindaki_olcum_yoldaki_her_baglantiyi_kanitlar()
    {
        Link[] links = [L("pc", "modem"), L("tekrar", "modem", Medium.Wifi), L("kamera", "tekrar", Medium.Wifi)];
        var s = ProvenSpeed.Compute(links, [M("pc", "kamera", 58, 58, MeasureMethod.PingLoad), M("pc", "tekrar", 79, 79, MeasureMethod.PingLoad)]);
        // Wi-Fi bağlantıları yankıyı iki kez taşır (gidiş ve dönüş), kablo tek yönde bir kez.
        Assert.Equal((116, 158), (Of(s, "kamera")!.Down, Of(s, "tekrar")!.Down));
        Assert.Equal(79, Of(s, "pc")!.Up);
        // Aynı tekrarlayıcının arkasındaki iki cihaz arasındaki trafik modem bağlantısından geçmez.
        s = ProvenSpeed.Compute([.. links, L("lap", "tekrar")], [M("lap", "kamera", 40, 40)]);
        Assert.Null(Of(s, "tekrar"));
    }

    [Fact]
    public void Kesin_deger_kucuk_oynamayla_en_aza_dusmez_ama_belirgin_yuksegi_kazanir()
    {
        Link[] links = [L("pc", "modem"), L("lap", "modem", Medium.Wifi), L("tel", "modem", Medium.Wifi)];
        Measurement[] ana = [M("pc", "modem", 920, 920, MeasureMethod.PingLoad), M("pc", "tel", 180, 170, MeasureMethod.Browser)];
        var s = Of(ProvenSpeed.Compute(links, [.. ana, M("lap", "tel", 190, 175)]), "tel")!;
        Assert.Equal((180, true), (s.Down, s.DownExact));
        s = Of(ProvenSpeed.Compute(links, [.. ana, M("lap", "tel", 260, 175)]), "tel")!;
        Assert.Equal((260, false), (s.Down, s.DownExact));
    }

    /// <summary>140 giderken 140 geliyorsa Wi-Fi 280 taşıyordur; türü bilinmeyen ve kablolu bağlantıda yankı olduğu gibi kalır.</summary>
    [Fact]
    public void Wifide_ping_yankisinin_gidisi_ve_donusu_toplanir()
    {
        double? Hiz(Medium m, double? oran) => Of(ProvenSpeed.Compute([L("pc", "modem", m) with { LinkRateDown = oran }], [M("pc", "modem", 140, 140, MeasureMethod.PingLoad)]), "pc")!.Down;
        Assert.Equal((280, 280, 140, 140), (Hiz(Medium.Wifi, 585), Hiz(Medium.Wifi, null), Hiz(Medium.Wired, 1000), Hiz(Medium.Unknown, null)));
        // Hat, bildirilen bağlantı hızından fazlasını taşıyamaz.
        Assert.Equal(200, Hiz(Medium.Wifi, 200));
        // Yön yön ölçülmüş hız varken toplam onun yerini almaz.
        var s = Of(ProvenSpeed.Compute([L("pc", "modem"), L("tel", "modem", Medium.Wifi)],
            [M("pc", "modem", 920, 920, MeasureMethod.PingLoad), M("pc", "tel", 187, 174, MeasureMethod.Browser), M("lap", "tel", 1, 1, error: "yok"), M("tel", "modem", 140, 140, MeasureMethod.PingLoad)]), "tel")!;
        Assert.Equal((187, true), (s.Down, s.DownExact));
    }

    [Fact]
    public void Iki_cihaz_arasinda_yanki_ancak_kablo_toplami_tasiyabiliyorsa_toplanir()
    {
        Link[] Ev(double? kablo) => [L("pc", "modem") with { LinkRateDown = kablo }, L("tel", "modem", Medium.Wifi)];
        var m = M("pc", "tel", 90, 90, MeasureMethod.PingLoad);
        var toplam = Echo.OneWay(Ev(1000), m);
        Assert.Equal((180, 180, true), (toplam.ForwardMbps, toplam.BackwardMbps, toplam.Summed));
        Assert.Same(m, Echo.OneWay(Ev(100), m));
        Assert.Same(m, Echo.OneWay(Ev(null), m));
        var gercek = M("pc", "tel", 187, 174, MeasureMethod.Browser);
        Assert.Same(gercek, Echo.OneWay(Ev(1000), gercek));
    }

    [Fact]
    public void Gosterilecek_olcum_en_guvenilir_yontemdir()
    {
        var t = DateTimeOffset.Parse("2026-12-28T10:00:00Z");
        var gercek = M("a", "b", 300, 290) with { At = t };
        var ping = M("a", "b", 150, 150, MeasureMethod.PingLoad) with { At = t.AddHours(2) };
        Assert.Equal(300, HubCore.Pick([gercek, ping]).ForwardMbps);
        Assert.Equal(150, HubCore.Pick([gercek, ping with { At = t.AddDays(2) }]).ForwardMbps);
        var hata = M("a", "b", 0, 0, error: "Bağlantı koptu") with { Id = "hata", ForwardMbps = null, BackwardMbps = null, At = t.AddHours(3) };
        var secilen = HubCore.Pick([gercek, hata]);
        Assert.Equal(300, secilen.ForwardMbps);
        Assert.Contains("Bağlantı koptu", secilen.Note);
        Assert.Equal("Bağlantı koptu", HubCore.Pick([hata]).Error);
    }

    /// <summary>Gerçek soketlerle uçtan uca akış: yabancı bağlantı alınmaz, sayaç ısınmayı saymaz.</summary>
    [Fact]
    public async Task Tcp_akisi_olculur()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var server = new SpeedServer();
        var token = Guid.NewGuid();
        server.Expect(token, 2);
        var wait = server.WaitAsync(token, 2, TimeSpan.FromSeconds(5), ct);
        await Assert.ThrowsAnyAsync<Exception>(async () =>
        {
            var yabanci = await SpeedServer.ConnectAsync(new IPEndPoint(IPAddress.Loopback, server.Port), null, Guid.NewGuid(), 1, TimeSpan.FromSeconds(2), ct);
            if (await yabanci[0].ReceiveAsync(new byte[1], ct) == 0) throw new IOException("kapatıldı");
        });
        var ends = await SpeedServer.ConnectAsync(new IPEndPoint(IPAddress.Loopback, server.Port), null, token, 2, TimeSpan.FromSeconds(3), ct);
        var other = await wait;
        Assert.NotNull(other);
        var send = Flow.SendAsync(ends, 0.6, ct);
        var r = await Flow.ReceiveAsync(other, 0.6, null, ct);
        Flow.Close(ends); Flow.Close(other);
        try { await send; } catch (Exception e) when (e is System.Net.Sockets.SocketException or ObjectDisposedException) { }
        Assert.NotNull(r);
        Assert.InRange(r.Seconds, 0.4, 0.8);
        Assert.True(r.Mbps > 200, $"{r.Mbps}");
    }

    [Fact]
    public async Task FlowMeter_gec_gelen_dilimde_tasmaz_ve_SpeedServer_zaman_asimini_temizler()
    {
        var ct = TestContext.Current.CancellationToken;
        var liveCalls = 0;
        var meter = new FlowMeter(0.1, 0.2, _ => liveCalls++);
        meter.Add(64_000);
        await Task.Delay(250, ct);
        meter.Add(64_000);
        Assert.True(liveCalls >= 1);

        await using var server = new SpeedServer();
        var token = Guid.NewGuid();
        server.Expect(token, 2);
        var wait = server.WaitAsync(token, 2, TimeSpan.FromMilliseconds(150), ct);
        var one = await SpeedServer.ConnectAsync(new IPEndPoint(IPAddress.Loopback, server.Port), null, token, 1, TimeSpan.FromSeconds(2), ct);
        Assert.Null(await wait);
        // Sunucu zaman aşımında yarım kalan soketi kapatmış olmalı.
        try
        {
            var n = await one[0].ReceiveAsync(new byte[1], ct).AsTask().WaitAsync(TimeSpan.FromSeconds(2), ct);
            Assert.Equal(0, n);
        }
        catch (System.Net.Sockets.SocketException) { }
        finally { Flow.Close(one); }
    }
}
