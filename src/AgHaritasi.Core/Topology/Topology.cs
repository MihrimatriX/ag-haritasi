using System.Globalization;
using AgHaritasi.Core.Identify;
using AgHaritasi.Core.Readers;

namespace AgHaritasi.Core.Topology;

/// <summary>Kullanıcının elle verdiği bağlantı.</summary>
public sealed record ManualLink(string? ParentId, Medium Medium, string? Band);

public sealed record TopologyInput
{
    public required IReadOnlyList<Device> Devices { get; init; }
    public required AdapterInfo SelfAdapter { get; init; }
    /// <summary>Program çalışan öteki bilgisayarların kendi kartlarından okudukları.</summary>
    public IReadOnlyDictionary<string, AdapterInfo> AgentAdapters { get; init; } = new Dictionary<string, AdapterInfo>();
    public IReadOnlyList<RouterTable> Tables { get; init; } = [];
    public IReadOnlyDictionary<string, ManualLink> Manual { get; init; } = new Dictionary<string, ManualLink>();
}

/// <summary>Taramada görünmeyen ama varlığı bilinen kutu: bir bilgisayarın bağlandığı, IP'si bulunamayan erişim noktası gibi.</summary>
public sealed record ExtraNode(string Id, string Name, string Reason);

public sealed record TopologyResult(IReadOnlyList<Link> Links, IReadOnlyList<ExtraNode> Extras);

/// <summary>
/// Kanıtları birleştirip "hangi cihaz neye bağlı" ağacını kurar. Kural basit: kesin bilgi tahmini ezer, elle verilen hepsini ezer,
/// bilinmeyen bilinmiyor olarak kalır.
/// </summary>
public static class TopologyBuilder
{
    public static TopologyResult Build(TopologyInput input)
    {
        var devices = input.Devices;
        var gateway = devices.FirstOrDefault(d => d.IsGateway);
        var extras = new Dictionary<string, ExtraNode>();
        var drafts = devices.Where(d => !d.IsGateway).ToDictionary(d => d.Id, d => new Draft(d));

        foreach (var d in drafts.Values) Guess(d, input);
        SharedMac(devices, drafts);
        foreach (var t in input.Tables) FromTable(t, devices, gateway, drafts);
        foreach (var self in devices.Where(d => d.IsSelf && !d.IsGateway)) FromAdapter(drafts[self.Id], input.SelfAdapter, "Bu bilgisayarın ağ kartı", devices, extras);
        foreach (var (id, a) in input.AgentAdapters) if (drafts.TryGetValue(id, out var d)) FromAdapter(d, a, "Cihazda çalışan program", devices, extras);
        foreach (var (id, m) in input.Manual) if (drafts.TryGetValue(id, out var d)) FromUser(d, m, devices, extras);

        // Kalanların üst kutusu bilinmiyor: ağda başka kutu yoksa modem olmak zorunda, varsa modem yalnızca tahmin.
        var boxes = devices.Count(d => !d.IsGateway && IsBox(d)) + extras.Count;
        foreach (var d in drafts.Values)
        {
            if (d.Parent is not null || gateway is null) continue;
            d.Parent = gateway.Id;
            d.ParentBy = boxes == 0 ? Certainty.Strong : Certainty.Guess;
            d.Reasons.Add(boxes == 0
                ? "Ağda başka erişim noktası görünmüyor, modeme bağlı sayıldı"
                : "Hangi kutuya bağlı olduğu okunamadı, modeme bağlı varsayıldı");
        }
        foreach (var x in extras.Values)
            if (gateway is not null && !drafts.ContainsKey(x.Id))
                drafts[x.Id] = new Draft(null) { Id = x.Id, Parent = gateway.Id, ParentBy = Certainty.Guess, Reasons = { x.Reason } };

        BreakCycles(drafts, gateway?.Id);
        return new TopologyResult([.. drafts.Values.Select(d => d.ToLink())], [.. extras.Values]);
    }

    public static bool IsBox(Device d) => (d.CustomKind ?? d.Kind) is DeviceKind.AccessPoint or DeviceKind.Switch or DeviceKind.Router;

    private sealed class Draft(Device? device)
    {
        public string Id = device?.Id ?? "";
        public readonly Device? Device = device;
        public string? Parent, Band, Port, Ssid;
        public Certainty ParentBy, MediumBy;
        public Medium Medium;
        public double? Down, Up;
        public int? Signal;
        public List<string> Reasons = [];

        public void SetMedium(Medium m, Certainty by, string? band = null)
        {
            if (m == Medium.Unknown || by < MediumBy) return;
            if (m != Medium) Band = null;
            (Medium, MediumBy) = (m, by);
            if (band is not null) Band = band;
        }

        public void SetParent(string? id, Certainty by)
        {
            if (id is null || id == Id || by < ParentBy) return;
            (Parent, ParentBy) = (id, by);
        }

        public Link ToLink() => new()
        {
            DeviceId = Id, ParentId = Parent, ParentCertainty = ParentBy, Medium = Medium, MediumCertainty = MediumBy, Band = Band, Port = Port, Ssid = Ssid,
            LinkRateDown = Down, LinkRateUp = Up, SignalDbm = Signal, Reasons = [.. Reasons.Distinct()],
        };
    }

    private static void Guess(Draft d, TopologyInput input)
    {
        var dev = d.Device!;
        var kind = dev.CustomKind ?? dev.Kind;
        if (kind is DeviceKind.Phone or DeviceKind.Tablet)
        {
            d.SetMedium(Medium.Wifi, Certainty.Guess);
            d.Reasons.Add("Telefon ve tabletler Wi-Fi kullanır");
        }
        else if (dev.Vendor is "Espressif" or "Tuya")
        {
            d.SetMedium(Medium.Wifi, Certainty.Guess);
            d.Reasons.Add($"{dev.Vendor} yongalı cihazlar Wi-Fi kullanır");
        }
        // Gecikme ancak ölçen bilgisayar kabloluysa bir şey söyler.
        else if (input.SelfAdapter.Medium == Medium.Wired && dev.Ping is { Received: >= 8 } p && !dev.IsSelf)
        {
            if (p.Median < 0.8 && p.P90 < 1.3)
            {
                d.SetMedium(Medium.Wired, Certainty.Guess);
                d.Reasons.Add($"Ping yanıtı hızlı ve düzenli ({Ms(p.Median)} ms): kabloluya benziyor");
            }
            else if (p.Median > 1.6 || p.P90 > 3.5)
            {
                d.SetMedium(Medium.Wifi, Certainty.Guess);
                d.Reasons.Add($"Ping yanıtı oynak ({Ms(p.Median)}–{Ms(p.P90)} ms): Wi-Fi'ya benziyor");
            }
        }
    }

    /// <summary>
    /// Kendi MAC adresini koyarak ileten tekrarlayıcılarda arkadaki bütün cihazlar tekrarlayıcının adresiyle görünür.
    /// Aynı MAC'i paylaşan adreslerden tekrarlayıcıya en çok benzeyen, ötekilerin üst kutusudur.
    /// </summary>
    private static void SharedMac(IReadOnlyList<Device> devices, Dictionary<string, Draft> drafts)
    {
        foreach (var g in devices.Where(d => d.Mac is not null && !d.IsSelf).GroupBy(d => d.Mac).Where(g => g.Count() > 1))
        {
            var box = g.FirstOrDefault(d => d.IsGateway) ?? g.FirstOrDefault(IsBox)
                ?? g.OrderBy(d => d.Ping?.Median ?? double.MaxValue).First();
            foreach (var d in g)
            {
                if (d.Id == box.Id || !drafts.TryGetValue(d.Id, out var t)) continue;
                t.SetParent(box.Id, Certainty.Strong);
                t.Reasons.Add($"{box.CustomName ?? box.Name ?? box.Ip} ile aynı MAC adresinden yanıt veriyor: onun arkasında");
            }
        }
    }

    public static Device? MatchRow(ClientRow row, IReadOnlyList<Device> devices)
    {
        var mac = MacAddress.Normalize(row.Mac);
        return devices.FirstOrDefault(d => mac is not null && d.Mac == mac && !d.Id.Contains('/'))
            ?? devices.FirstOrDefault(d => row.Ip is not null && d.Ip == row.Ip);
    }

    private static void FromTable(RouterTable table, IReadOnlyList<Device> devices, Device? gateway, Dictionary<string, Draft> drafts)
    {
        foreach (var row in table.Rows)
        {
            var dev = MatchRow(row, devices);
            if (dev is null || !drafts.TryGetValue(dev.Id, out var d)) continue;
            d.SetMedium(row.Medium, Certainty.Certain, row.Band);
            if (row.Medium != Medium.Unknown || row.ParentMac is not null)
            {
                var parentMac = MacAddress.Normalize(row.ParentMac);
                var parent = parentMac is null ? gateway : devices.FirstOrDefault(x => x.Mac == parentMac) ?? devices.FirstOrDefault(x => x.Id != dev.Id && MacAddress.SameBox(x.Mac, parentMac));
                // Üst kutu tabloda var ama taramada yoksa uydurma: üst bilinmiyor kalsın.
                if (parent is not null) d.SetParent(parent.Id, d.ParentBy == Certainty.Strong && parentMac is null ? Certainty.Guess : Certainty.Certain);
            }
            d.Port ??= row.Port;
            d.Ssid ??= row.Ssid;
            d.Down = row.RateDown ?? d.Down;
            d.Up = row.RateUp ?? d.Up;
            d.Signal = row.SignalDbm ?? d.Signal;
            d.Reasons.Clear();
            d.Reasons.Add($"{table.Source} böyle bildiriyor");
        }
    }

    private static void FromAdapter(Draft d, AdapterInfo a, string who, IReadOnlyList<Device> devices, Dictionary<string, ExtraNode> extras)
    {
        if (a.Medium == Medium.Unknown) return;
        d.SetMedium(a.Medium, Certainty.Certain, a.Band);
        d.Down = a.LinkRateDown ?? d.Down;
        d.Up = a.LinkRateUp ?? d.Up;
        d.Signal = a.SignalDbm ?? d.Signal;
        d.Ssid = a.Ssid ?? d.Ssid;
        d.Reasons.RemoveAll(r => !r.EndsWith("böyle bildiriyor", StringComparison.Ordinal));
        d.Reasons.Add(a.Medium == Medium.Wifi ? $"{who} Wi-Fi bağlantısını bildiriyor" : $"{who} kablo bağlantısını bildiriyor");
        if (a is { LocationBlocked: true, Band: not null }) d.Reasons.Add($"{a.Band} GHz olduğu hızından anlaşılıyor: bu kart {a.LinkRateDown:0} Mbps'e başka bantta çıkamaz");
        if (a.LocationBlocked) d.Reasons.Add("Windows konum izni kapalı olduğu için hangi erişim noktasına bağlı olduğu okunamadı");
        if (a.Medium != Medium.Wifi || MacAddress.Normalize(a.Bssid) is not { } bssid) return;

        var box = devices.FirstOrDefault(x => x.Mac == bssid && !x.IsSelf) ?? devices.Where(x => (x.IsGateway || IsBox(x)) && MacAddress.SameBox(x.Mac, bssid)).OrderByDescending(x => x.IsGateway).FirstOrDefault()
            ?? devices.FirstOrDefault(x => !x.IsSelf && x.Id != d.Id && !x.RandomMac && MacAddress.SameBox(x.Mac, bssid));
        if (box is not null)
        {
            d.SetParent(box.Id, Certainty.Certain);
            d.Reasons.Add($"Bağlandığı yayının adresi ({bssid}) {box.CustomName ?? box.Name ?? box.Ip} ile aynı kutudan");
            return;
        }
        var id = "ap:" + bssid;
        // Aynı kutunun 2.4 ve 5 GHz yayınları ayrı adres taşır; tek kutu say.
        var same = extras.Keys.FirstOrDefault(k => MacAddress.SameBox(k[3..], bssid));
        id = same ?? id;
        extras.TryAdd(id, new ExtraNode(id, "Tanınmayan erişim noktası", $"{d.Device?.CustomName ?? d.Device?.Name ?? "Bir cihaz"} {bssid} adresli yayına bağlı; bu adres taramadaki hiçbir cihazla eşleşmedi. Modemin kendi yayını da olabilir."));
        d.SetParent(id, Certainty.Certain);
    }

    private static void FromUser(Draft d, ManualLink m, IReadOnlyList<Device> devices, Dictionary<string, ExtraNode> extras)
    {
        var validParent = m.ParentId is not null && (devices.Any(x => x.Id == m.ParentId) || extras.ContainsKey(m.ParentId));
        var changed = (validParent && m.ParentId != d.Parent)
            || (m.Medium != Medium.Unknown && m.Medium != d.Medium)
            || (m.Medium == Medium.Wifi && m.Band != d.Band);
        if (validParent) d.SetParent(m.ParentId, Certainty.Manual);
        d.SetMedium(m.Medium, Certainty.Manual, m.Band);
        if (m.Medium != Medium.Unknown) d.Band = m.Medium == Medium.Wifi ? m.Band : null;
        if (changed)
        {
            d.Port = null;
            d.Down = null;
            d.Up = null;
            d.Signal = null;
            d.Ssid = null;
        }
        d.Reasons.Clear();
        d.Reasons.Add("Bunu sen belirledin");
    }

    /// <summary>İki kutu birbirinin üstünde görünürse (elle yanlış seçim gibi) harita dönmesin.</summary>
    private static void BreakCycles(Dictionary<string, Draft> drafts, string? root)
    {
        foreach (var d in drafts.Values)
        {
            var seen = new HashSet<string> { d.Id };
            var at = d;
            while (at.Parent is { } p && drafts.TryGetValue(p, out var up))
            {
                if (!seen.Add(up.Id)) { up.Parent = root; up.ParentBy = Certainty.Guess; break; }
                at = up;
            }
        }
    }

    private static string Ms(double v) => v.ToString("0.0#", CultureInfo.InvariantCulture).Replace('.', ',');
}
