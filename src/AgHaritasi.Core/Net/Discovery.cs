using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace AgHaritasi.Core.Net;

/// <summary>Bir cihazın kendisi hakkında ağa söyledikleri. Hepsi karşı tarafın iddiasıdır, yalnızca ad ve tür için kullanılır.</summary>
public sealed class Hints
{
    public string? DnsName, MdnsName, NetBiosName, UpnpName, UpnpMaker, UpnpModel, HttpTitle, HttpServer, MdnsModel;
    public readonly HashSet<string> UpnpTypes = new(StringComparer.OrdinalIgnoreCase);
    public readonly HashSet<string> Services = new(StringComparer.OrdinalIgnoreCase);
    public readonly HashSet<int> Ports = [];
    public string? UpnpLocation;
}

public static partial class Discovery
{
    private static readonly string[] MdnsServices =
    [
        "_services._dns-sd._udp.local", "_googlecast._tcp.local", "_airplay._tcp.local", "_raop._tcp.local", "_ipp._tcp.local",
        "_printer._tcp.local", "_pdl-datastream._tcp.local", "_hap._tcp.local", "_spotify-connect._tcp.local", "_androidtvremote2._tcp.local",
        "_smb._tcp.local", "_ssh._tcp.local", "_workstation._tcp.local", "_device-info._tcp.local", "_apple-mobdev2._tcp.local",
        "_companion-link._tcp.local", "_sonos._tcp.local", "_homekit._tcp.local", "_matter._tcp.local", "_esphomelib._tcp.local",
        "_shelly._tcp.local", "_hue._tcp.local", "_amzn-wplay._tcp.local", "_nvstream._tcp.local", "_http._tcp.local",
    ];

    public static async Task CollectAsync(LocalNetwork net, IReadOnlyList<IPAddress> ips, ConcurrentDictionary<IPAddress, Hints> hints, CancellationToken ct)
    {
        await Task.WhenAll(
            Safe(() => MdnsAsync(net, ips, hints, ct)),
            Safe(() => SsdpAsync(net, hints, ct)),
            Safe(() => NetBiosAsync(net, ips, hints, ct)),
            Safe(() => ReverseDnsAsync(net, ips, hints, ct)),
            Safe(() => PortsAsync(ips, hints, ct)));
        await Safe(() => HttpAsync(net, hints, ct));
    }

    private static async Task Safe(Func<Task> f)
    {
        try { await f(); }
        catch (Exception e) when (e is SocketException or IOException or HttpRequestException) { }
    }

    private static Hints At(ConcurrentDictionary<IPAddress, Hints> h, IPAddress ip) => h.GetOrAdd(ip, _ => new Hints());

    private static Socket Udp(LocalNetwork net)
    {
        var s = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
        s.Bind(new IPEndPoint(net.Address, 0));
        if (OperatingSystem.IsWindows()) // Kapalı porta giden paketin ICMP yanıtı alıcıyı düşürmesin (SIO_UDP_CONNRESET).
            try { s.IOControl(-1744830452, [0, 0, 0, 0], null); } catch (SocketException) { }
        return s;
    }

    private static async Task ListenAsync(Socket s, TimeSpan time, Action<IPAddress, byte[]> onPacket, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(time);
        var buf = new byte[9000];
        try
        {
            while (true)
            {
                var r = await s.ReceiveFromAsync(buf, SocketFlags.None, new IPEndPoint(IPAddress.Any, 0), cts.Token);
                onPacket(((IPEndPoint)r.RemoteEndPoint).Address, buf[..r.ReceivedBytes]);
            }
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { }
    }

    private static async Task MdnsAsync(LocalNetwork net, IReadOnlyList<IPAddress> ips, ConcurrentDictionary<IPAddress, Hints> hints, CancellationToken ct)
    {
        using var s = Udp(net);
        s.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.MulticastTimeToLive, 1);
        var group = new IPEndPoint(IPAddress.Parse("224.0.0.251"), 5353);
        var listen = ListenAsync(s, TimeSpan.FromSeconds(3.5), (from, packet) =>
        {
            if (!net.Contains(from)) return;
            var h = At(hints, from);
            lock (h)
                foreach (var r in DnsMessage.Parse(packet))
                {
                    if (r.Type == DnsMessage.Ptr && r.Name.EndsWith("in-addr.arpa", StringComparison.OrdinalIgnoreCase)) h.MdnsName ??= HostOf(r.Target);
                    else if (r.Type == DnsMessage.Ptr && r.Name.StartsWith("_services.", StringComparison.Ordinal)) AddService(h, r.Target);
                    else if (r.Type == DnsMessage.Ptr) { AddService(h, r.Name); }
                    else if (r.Type == DnsMessage.A && from.Equals(r.Address)) h.MdnsName ??= HostOf(r.Name);
                    else if (r.Type == DnsMessage.Txt)
                        foreach (var t in r.Texts)
                        {
                            var eq = t.IndexOf('=');
                            if (eq <= 0) continue;
                            var (key, value) = (t[..eq].ToLowerInvariant(), t[(eq + 1)..].Trim());
                            if (value.Length is 0 or > 60) continue;
                            if (key == "fn") h.UpnpName ??= value; // Chromecast'in kullanıcıya görünen adı
                            else if (key is "md" or "model" or "am" or "ty") h.MdnsModel ??= value;
                        }
                }
        }, ct);
        for (var round = 0; round < 2; round++)
        {
            foreach (var chunk in MdnsServices.Chunk(9))
                await s.SendToAsync(DnsMessage.Query(0, chunk.Select(n => (n, DnsMessage.Ptr)), false, true), SocketFlags.None, group, ct);
            foreach (var chunk in ips.Chunk(12))
                await s.SendToAsync(DnsMessage.Query(0, chunk.Select(ip => (DnsMessage.ReverseName(ip), DnsMessage.Ptr)), false, true), SocketFlags.None, group, ct);
            await Task.Delay(900, ct);
        }
        await listen;

        static void AddService(Hints h, string? name)
        {
            if (name is null) return;
            var m = ServiceName().Match(name);
            if (m.Success) h.Services.Add(m.Groups[1].Value);
        }
    }

    /// <summary>Tam addan cihazın kısa adı. Bazı modemler adını bilmedikleri cihaz için adresin kendisini döndürür; o bir ad değildir.</summary>
    internal static string? HostOf(string? n)
    {
        if (string.IsNullOrEmpty(n) || Address().IsMatch(n)) return null;
        var host = n.EndsWith(".local", StringComparison.OrdinalIgnoreCase) ? n[..^6] : n.Split('.')[0];
        return host.Length is 0 or > 63 || Uuid().IsMatch(host) ? null : host;
    }

    private static async Task SsdpAsync(LocalNetwork net, ConcurrentDictionary<IPAddress, Hints> hints, CancellationToken ct)
    {
        using var s = Udp(net);
        s.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.MulticastTimeToLive, 1);
        var group = new IPEndPoint(IPAddress.Parse("239.255.255.250"), 1900);
        var locations = new ConcurrentDictionary<string, IPAddress>();
        var listen = ListenAsync(s, TimeSpan.FromSeconds(3.5), (from, packet) =>
        {
            if (!net.Contains(from)) return;
            var text = Encoding.UTF8.GetString(packet);
            var h = At(hints, from);
            if (Header(text, "ST") is { } st) lock (h) h.UpnpTypes.Add(st);
            // Adres paketi yollayan cihazın kendisi değilse açılmaz: ağdaki biri bizi başka yere yönlendiremesin.
            if (Header(text, "LOCATION") is { } loc && Uri.TryCreate(loc, UriKind.Absolute, out var u) && u.Scheme == "http" &&
                IPAddress.TryParse(u.Host, out var ip) && ip.Equals(from)) locations.TryAdd(loc, from);
        }, ct);
        for (var round = 0; round < 2; round++)
        {
            foreach (var st in (string[])["ssdp:all", "upnp:rootdevice", "urn:schemas-upnp-org:device:InternetGatewayDevice:1"])
                await s.SendToAsync(Encoding.ASCII.GetBytes($"M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: {st}\r\n\r\n"), SocketFlags.None, group, ct);
            await Task.Delay(700, ct);
        }
        await listen;
        await Parallel.ForEachAsync(locations.Take(60), new ParallelOptions { MaxDegreeOfParallelism = 12, CancellationToken = ct }, async (l, c) =>
        {
            if (await GetTextAsync(l.Key, c) is not { } xml) return;
            try
            {
                using var reader = XmlReader.Create(new StringReader(xml), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null });
                var dev = XDocument.Load(reader).Descendants().FirstOrDefault(e => e.Name.LocalName == "device");
                string? Val(string n) => dev?.Elements().FirstOrDefault(e => e.Name.LocalName == n)?.Value.Trim() is { Length: > 0 and < 80 } v ? v : null;
                var h = At(hints, l.Value);
                lock (h)
                {
                    h.UpnpName ??= Val("friendlyName");
                    h.UpnpMaker ??= Val("manufacturer");
                    h.UpnpModel ??= Val("modelName");
                    if (Val("deviceType") is { } t) { h.UpnpTypes.Add(t); if (t.Contains("InternetGatewayDevice")) h.UpnpLocation = l.Key; }
                }
            }
            catch (XmlException) { }
        });
    }

    private static string? Header(string text, string name)
    {
        foreach (var line in text.Split('\n'))
        {
            var i = line.IndexOf(':');
            if (i > 0 && line[..i].Trim().Equals(name, StringComparison.OrdinalIgnoreCase)) return line[(i + 1)..].Trim();
        }
        return null;
    }

    private static async Task NetBiosAsync(LocalNetwork net, IReadOnlyList<IPAddress> ips, ConcurrentDictionary<IPAddress, Hints> hints, CancellationToken ct)
    {
        // NBSTAT sorgusu: "*" adı, tür 0x21.
        byte[] q = [0x41, 0x48, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0x20, .. "CK"u8, .. Enumerable.Repeat((byte)'A', 30), 0, 0, 0x21, 0, 1];
        using var s = Udp(net);
        var listen = ListenAsync(s, TimeSpan.FromSeconds(2.2), (from, p) =>
        {
            if (ParseNetBios(p) is not { } name) return;
            var h = At(hints, from);
            lock (h) h.NetBiosName ??= name;
        }, ct);
        for (var round = 0; round < 2; round++)
        {
            foreach (var ip in ips) try { await s.SendToAsync(q, SocketFlags.None, new IPEndPoint(ip, 137), ct); } catch (SocketException) { }
            await Task.Delay(500, ct);
        }
        await listen;
    }

    internal static string? ParseNetBios(ReadOnlySpan<byte> p)
    {
        const int at = 56; // başlık 12 + ad 34 + tür, sınıf, TTL, uzunluk 10
        if (p.Length <= at) return null;
        for (int i = 0, n = p[at]; i < n && at + 1 + (i + 1) * 18 <= p.Length; i++)
        {
            var e = p.Slice(at + 1 + i * 18, 18);
            if (e[15] != 0 || (e[16] & 0x80) != 0) continue; // iş istasyonu adı, grup değil
            var name = Encoding.ASCII.GetString(e[..15]).TrimEnd('\0', ' ');
            if (name.Length > 0) return name;
        }
        return null;
    }

    /// <summary>Modemin DNS'i, DHCP'de verilen adları çoğunlukla ters sorguda söyler.</summary>
    private static async Task ReverseDnsAsync(LocalNetwork net, IReadOnlyList<IPAddress> ips, ConcurrentDictionary<IPAddress, Hints> hints, CancellationToken ct)
    {
        using var s = Udp(net);
        var listen = ListenAsync(s, TimeSpan.FromSeconds(2.2), (from, p) =>
        {
            if (!from.Equals(net.Gateway) || p.Length < 12) return;
            var i = p[0] << 8 | p[1];
            if (i >= ips.Count) return;
            foreach (var r in DnsMessage.Parse(p))
                if (r is { Type: DnsMessage.Ptr, Target.Length: > 0 })
                {
                    var h = At(hints, ips[i]);
                    lock (h) h.DnsName ??= HostOf(r.Target);
                }
        }, ct);
        for (var round = 0; round < 2; round++)
        {
            for (var i = 0; i < ips.Count; i++)
                await s.SendToAsync(DnsMessage.Query((ushort)i, [(DnsMessage.ReverseName(ips[i]), DnsMessage.Ptr)], true), SocketFlags.None, new IPEndPoint(net.Gateway, 53), ct);
            await Task.Delay(500, ct);
        }
        await listen;
    }

    private static readonly int[] ProbePorts = [22, 53, 80, 139, 443, 445, 515, 554, 631, 1400, 3389, 5000, 7000, 8008, 8060, 8080, 9100, 62078];

    private static Task PortsAsync(IReadOnlyList<IPAddress> ips, ConcurrentDictionary<IPAddress, Hints> hints, CancellationToken ct) =>
        Parallel.ForEachAsync(ips.SelectMany(ip => ProbePorts.Select(port => (ip, port))), new ParallelOptions { MaxDegreeOfParallelism = 96, CancellationToken = ct }, async (x, c) =>
        {
            using var s = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
            s.LingerState = new LingerOption(true, 0);
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(c);
            cts.CancelAfter(600);
            try
            {
                await s.ConnectAsync(new IPEndPoint(x.ip, x.port), cts.Token);
                var h = At(hints, x.ip);
                lock (h) h.Ports.Add(x.port);
            }
            catch (Exception e) when (e is SocketException || (e is OperationCanceledException && !c.IsCancellationRequested)) { }
        });

    private static Task HttpAsync(LocalNetwork net, ConcurrentDictionary<IPAddress, Hints> hints, CancellationToken ct) =>
        Parallel.ForEachAsync(hints.Where(h => h.Value.Ports.Contains(80)).ToList(), new ParallelOptions { MaxDegreeOfParallelism = 12, CancellationToken = ct }, async (h, c) =>
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(c);
            cts.CancelAfter(2500);
            try
            {
                using var r = await Http.GetAsync($"http://{h.Key}/", HttpCompletionOption.ResponseHeadersRead, cts.Token);
                var server = r.Headers.Server.ToString();
                var realm = r.Headers.WwwAuthenticate.ToString();
                var body = await ReadLimitedAsync(r, cts.Token);
                var title = WebUtility.HtmlDecode(Title().Match(body).Groups[1].Value).Trim();
                lock (h.Value)
                {
                    if (server.Length is > 0 and < 80) h.Value.HttpServer = server;
                    if (title.Length is > 0 and < 80) h.Value.HttpTitle = title;
                    else if (realm.Length is > 0 and < 100) h.Value.HttpTitle = realm;
                }
            }
            catch (Exception e) when (e is HttpRequestException or IOException || (e is OperationCanceledException && !c.IsCancellationRequested)) { }
        });

    /// <summary>Ev ağındaki cihazlara yönlendirme izlemeden, vekil sunucu kullanmadan bağlanır.</summary>
    internal static readonly HttpClient Http = new(new SocketsHttpHandler { AllowAutoRedirect = false, UseProxy = false, UseCookies = false, ConnectTimeout = TimeSpan.FromSeconds(2) })
    { Timeout = TimeSpan.FromSeconds(6) };

    private static async Task<string?> GetTextAsync(string url, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(2500);
        try
        {
            using var r = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, cts.Token);
            return r.IsSuccessStatusCode ? await ReadLimitedAsync(r, cts.Token) : null;
        }
        catch (Exception e) when (e is HttpRequestException or IOException || (e is OperationCanceledException && !ct.IsCancellationRequested)) { return null; }
    }

    private static async Task<string> ReadLimitedAsync(HttpResponseMessage r, CancellationToken ct)
    {
        await using var s = await r.Content.ReadAsStreamAsync(ct);
        var buf = new byte[64 * 1024];
        var n = 0;
        while (n < buf.Length)
        {
            var k = await s.ReadAsync(buf.AsMemory(n), ct);
            if (k == 0) break;
            n += k;
        }
        return Encoding.UTF8.GetString(buf, 0, n);
    }

    [GeneratedRegex(@"(_[A-Za-z0-9\-]+)\._(?:tcp|udp)(?:\.|$)")] private static partial Regex ServiceName();
    [GeneratedRegex(@"<title[^>]*>([^<]{1,120})", RegexOptions.IgnoreCase)] private static partial Regex Title();
    [GeneratedRegex(@"^[0-9a-f]{8}-[0-9a-f]{4}-|^[0-9a-f]{32}$", RegexOptions.IgnoreCase)] private static partial Regex Uuid();
    [GeneratedRegex(@"^\d{1,3}(\.\d{1,3}){3}(\.|$)")] private static partial Regex Address();
}
