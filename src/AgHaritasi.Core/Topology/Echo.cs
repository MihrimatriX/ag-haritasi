using AgHaritasi.Core.Measure;

namespace AgHaritasi.Core.Topology;

/// <summary>
/// Ping yankısını hattın hızına çevirir. Aynı veri hem gider hem döner; Wi-Fi'da iki yön aynı havayı paylaşır, yani 140 giderken 140
/// geliyorsa hat 280 taşıyordur. Kabloda yönler birbirini yavaşlatmaz, orada yankı hattın tek yöndeki hızını gösterir.
/// </summary>
public static class Echo
{
    /// <summary>Yankının, içinden geçtiği tek bir bağlantı için kanıtladığı hız. Bildirilen bağlantı hızı aşılamaz.</summary>
    public static double On(Link link, double mbps) =>
        link.Medium is Medium.Wifi ? Math.Max(mbps, Math.Min(2 * mbps, link.LinkRateDown ?? double.MaxValue)) : mbps;

    /// <summary>İki cihaz arasındaki tek yönlü hız. Yoldaki kablo toplamı taşıyamayabilirse yankı olduğu gibi kalır.</summary>
    public static double Between(IReadOnlyList<Link> links, string from, string to, double mbps)
    {
        var byId = links.ToDictionary(l => l.DeviceId);
        if (ProvenSpeed.Path(byId, from, to) is not { } path) return mbps;
        var air = path.Select(p => byId[p.Id]).Where(l => l.Medium is Medium.Wifi).Select(l => On(l, mbps)).DefaultIfEmpty(mbps).Min();
        return path.All(p => byId[p.Id].Medium is Medium.Wifi || byId[p.Id].LinkRateDown >= air) ? air : mbps;
    }

    /// <summary>Gösterilecek ölçüm: ping yankısıysa tek yönlü hıza çevrilmiş hali.</summary>
    public static Measurement OneWay(IReadOnlyList<Link> links, Measurement m)
    {
        if (m is not { Method: MeasureMethod.PingLoad, ForwardMbps: { } v }) return m;
        var one = Between(links, m.FromId, m.ToId, v);
        return one > v ? m with { ForwardMbps = one, BackwardMbps = one, Summed = true } : m;
    }
}
