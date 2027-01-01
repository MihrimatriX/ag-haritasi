using System.Collections.Concurrent;
using System.Net;
using AgHaritasi.Core.Identify;
using AgHaritasi.Core.Measure;
using AgHaritasi.Core.Net;

namespace AgHaritasi.Core;

public sealed record ScanProgress(string Phase, int Step, int Steps);

public sealed record ScanResult(LocalNetwork Network, AdapterInfo Adapter, IReadOnlyList<Device> Devices, IReadOnlyDictionary<string, Hints> Hints);

/// <summary>Ağı tarar: kim var, adı ne, ne tür bir cihaz.</summary>
public static class Scanner
{
    private static readonly Dictionary<IPAddress, PingStats> NoPings = [];
    private static readonly Dictionary<IPAddress, Hints> NoHints = [];

    public static async Task<ScanResult> RunAsync(LocalNetwork net, Action<ScanProgress>? progress, Action<IReadOnlyList<Device>>? partial, CancellationToken ct)
    {
        const int steps = 3;
        progress?.Invoke(new("Cihazlar aranıyor", 1, steps));
        var adapter = await Task.Run(() => Adapter.Read(net), ct);
        var hosts = net.Hosts();
        IReadOnlyList<Neighbor> found = [];
        for (var round = 0; round < 3; round++) // uyuyan telefonlar ilk sorguyu kaçırabilir
        {
            var known = found.Select(f => f.Ip).ToHashSet();
            await Neighbors.PokeAsync(net, [.. hosts.Where(h => !known.Contains(h) && !h.Equals(net.Address))], ct);
            await Task.Delay(round == 0 ? 900 : 1300, ct);
            found = Neighbors.Read(net);
            partial?.Invoke(Build(net, adapter, found, NoPings, NoHints));
        }

        progress?.Invoke(new("Yanıt süreleri ölçülüyor", 2, steps));
        var pings = new ConcurrentDictionary<IPAddress, PingStats>();
        await Parallel.ForEachAsync(found, new ParallelOptions { MaxDegreeOfParallelism = 16, CancellationToken = ct }, async (n, c) =>
        {
            if (await PingLoad.IdleAsync(n.Ip, 16, c) is { } p) pings[n.Ip] = p;
        });
        // Ne ping'e ne de taze ARP'a yanıt veren kayıt, ağdan ayrılmış bir cihazın izidir.
        var doubtful = found.Where(n => !n.Fresh && !pings.ContainsKey(n.Ip)).ToList();
        var gone = new ConcurrentBag<IPAddress>();
        await Parallel.ForEachAsync(doubtful, new ParallelOptions { MaxDegreeOfParallelism = 24, CancellationToken = ct }, async (n, c) =>
        {
            if (await Task.Run(() => Neighbors.Resolve(net, n.Ip), c) is null) gone.Add(n.Ip);
        });
        found = [.. found.Where(n => !gone.Contains(n.Ip))];
        partial?.Invoke(Build(net, adapter, found, pings, NoHints));

        progress?.Invoke(new("Adlar ve türler okunuyor", 3, steps));
        var hints = new ConcurrentDictionary<IPAddress, Hints>();
        await Discovery.CollectAsync(net, [.. found.Select(f => f.Ip)], hints, ct);
        var devices = Build(net, adapter, found, pings, hints);
        var byId = devices.Where(d => hints.ContainsKey(IPAddress.Parse(d.Ip))).ToDictionary(d => d.Id, d => hints[IPAddress.Parse(d.Ip)]);
        return new ScanResult(net, adapter, devices, byId);
    }

    /// <summary>
    /// Cihazın kalıcı kimliği MAC adresidir. Aynı MAC birden çok adreste görünüyorsa (tekrarlayıcının arkası) IP de eklenir.
    /// </summary>
    internal static IReadOnlyList<Device> Build(LocalNetwork net, AdapterInfo adapter, IReadOnlyList<Neighbor> found,
        IReadOnlyDictionary<IPAddress, PingStats> pings, IReadOnlyDictionary<IPAddress, Hints> hints)
    {
        var now = DateTimeOffset.Now;
        var shared = found.Select(f => f.Mac).Concat(net.Mac is not null ? [net.Mac] : []).GroupBy(m => m).Where(g => g.Count() > 1).Select(g => g.Key).ToHashSet();
        var list = new List<Device>
        {
            new()
            {
                Id = net.Mac ?? "ip:" + net.Address, Ip = net.Address.ToString(), Mac = net.Mac, Vendor = Vendors.Lookup(net.Mac), Name = Environment.MachineName,
                NameSource = "bu bilgisayar", Kind = DeviceKind.Computer, KindReason = "Uygulama burada çalışıyor", IsSelf = true, LastSeen = now,
                RandomMac = net.Mac is { } m && MacAddress.IsRandom(m),
            },
        };
        foreach (var n in found.OrderBy(f => Ipv4.ToUInt(f.Ip)))
        {
            var h = hints.GetValueOrDefault(n.Ip) ?? new Hints();
            var ping = pings.GetValueOrDefault(n.Ip);
            var gw = n.Ip.Equals(net.Gateway);
            // Paylaşılan MAC tekrarlayıcınındır; arkasındaki cihazın üreticisini söylemez.
            var behind = shared.Contains(n.Mac) && !gw && Classifier.KindOf(h, null, false, false, Classifier.NameOf(h).Name, 0).Kind != DeviceKind.AccessPoint;
            var vendor = behind ? null : Vendors.Lookup(n.Mac);
            var random = MacAddress.IsRandom(n.Mac);
            var (name, source) = Classifier.NameOf(h);
            var (kind, reason) = Classifier.KindOf(h, vendor, random, gw, name, ping?.Ttl ?? 0);
            list.Add(new Device
            {
                Id = shared.Contains(n.Mac) ? $"{n.Mac}/{n.Ip}" : n.Mac,
                Ip = n.Ip.ToString(), Mac = n.Mac, RandomMac = random, Vendor = vendor, Name = name, NameSource = source, Model = Classifier.ModelOf(h) ?? (gw ? h.HttpTitle : null),
                Kind = kind, KindReason = reason, IsGateway = gw, LastSeen = now, Ping = ping,
                Services = [.. h.Services.Order()],
            });
        }
        return list;
    }
}
