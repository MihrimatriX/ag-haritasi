namespace AgHaritasi.Core.Topology;

/// <summary>
/// Bir bağlantının taşıdığı kanıtlanmış hız. İki cihaz arasındaki ölçüm, yol üstündeki her bağlantının en az o kadar hızlı olduğunu
/// gösterir; bağlantının değeri, içinden geçen ölçümlerin en yükseğidir. Yani hep alt sınırdır, hiç uydurma sayı yoktur.
/// </summary>
/// <param name="Down">Cihaza doğru, Mbps.</param>
/// <param name="Up">Cihazdan dışarı, Mbps.</param>
/// <param name="DownExact">Yolu bu bağlantının sınırladığı biliniyor: değer alt sınır değil, hızın kendisi.</param>
public sealed record LinkSpeed(string DeviceId, double? Down, double? Up, bool DownExact, bool UpExact, string? DownBy, string? UpBy);

public static class ProvenSpeed
{
    /// <summary>Ölçümler arasındaki doğal oynama. Bundan küçük farklar aynı hız sayılır.</summary>
    private const double Tolerance = 1.15;

    private sealed record Sample(double Mbps, Measurement By, List<(string Id, bool Away)> Path);

    public static IReadOnlyList<LinkSpeed> Compute(IReadOnlyList<Link> links, IEnumerable<Measurement> measurements)
    {
        var byId = links.ToDictionary(l => l.DeviceId);
        var samples = new Dictionary<(string Id, bool Up), List<Sample>>();
        foreach (var m in measurements)
        {
            if (m.Error is not null || Path(byId, m.FromId, m.ToId) is not { } path) continue;
            foreach (var (id, away) in path)
            {
                // From tarafındaki bağlantılarda ileri akış cihazdan dışarı, To tarafında cihaza doğru gider.
                Add(id, true, away ? m.ForwardMbps : m.BackwardMbps);
                Add(id, false, away ? m.BackwardMbps : m.ForwardMbps);
            }
            void Add(string id, bool up, double? v)
            {
                if (v is not > 0) return;
                if (m.Method is MeasureMethod.PingLoad) v = Echo.On(byId[id], v.Value);
                if (!samples.TryGetValue((id, up), out var l)) samples[(id, up)] = l = [];
                l.Add(new Sample(v.Value, m, path));
            }
        }
        var proven = samples.ToDictionary(s => s.Key, s => s.Value.Max(x => x.Mbps));
        return [.. samples.Keys.Select(k => k.Id).Distinct().Select(id =>
        {
            var (down, up) = (Pick(id, false), Pick(id, true));
            return new LinkSpeed(id, down?.Best.Mbps, up?.Best.Mbps, down?.Exact ?? false, up?.Exact ?? false, down?.Best.By.Id, up?.Best.By.Id);
        })];

        // Kesin bir ölçüm varken, ondan ancak ölçüm oynaması kadar yüksek bir alt sınır onu "en az"a düşürmesin.
        (Sample Best, bool Exact)? Pick(string id, bool up)
        {
            if (!samples.TryGetValue((id, up), out var all)) return null;
            var top = all.MaxBy(s => s.Mbps)!;
            var exact = all.Where(s => IsLimit(id, up, s)).MaxBy(s => s.Mbps);
            // Wi-Fi'da ping'den çıkan değer iki yönün toplamıdır; yön yön ölçülmüş hız varken onun yerini almaz.
            var summed = top.By.Method is MeasureMethod.PingLoad && byId[id].Medium is Medium.Wifi;
            return exact is not null && (summed || top.Mbps <= exact.Mbps * Tolerance) ? (exact, true) : (top, false);
        }

        // Ölçülen hız ancak yoldaki öteki bağlantıların hepsi belirgin biçimde daha hızlıysa bu bağlantının kendi hızıdır.
        // Yolda ikinci bir Wi-Fi varsa ikisi havayı paylaşır; o zaman da yalnızca alt sınırdır.
        bool IsLimit(string id, bool up, Sample s)
        {
            if (s.By.Method is MeasureMethod.PingLoad or MeasureMethod.WebRtc) return false;
            var forward = s.Path.First(p => p.Id == id).Away == up;
            return s.Path.All(p => p.Id == id || (byId[p.Id].Medium is not (Medium.Wifi or Medium.Unknown) && proven.GetValueOrDefault((p.Id, p.Away == forward)) >= s.Mbps * Tolerance));
        }
    }

    /// <summary>Ölçümün geçtiği bağlantılar. Away: bağlantı From tarafında, yani ileri akış cihazdan modeme doğru.</summary>
    internal static List<(string Id, bool Away)>? Path(IReadOnlyDictionary<string, Link> links, string a, string b)
    {
        var from = Climb(a);
        var to = Climb(b);
        var meet = from.FirstOrDefault(to.Contains);
        if (meet is null) return null;
        return [.. from.TakeWhile(x => x != meet).Select(x => (x, true)), .. to.TakeWhile(x => x != meet).Select(x => (x, false))];

        List<string> Climb(string id)
        {
            var path = new List<string> { id };
            while (path.Count < 32 && links.TryGetValue(path[^1], out var l) && l.ParentId is { } p) path.Add(p);
            return path;
        }
    }
}
