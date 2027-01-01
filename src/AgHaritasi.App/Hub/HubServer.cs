using System.Net;
using System.Security.Cryptography;
using System.Text;
using AgHaritasi.App.Peers;
using AgHaritasi.App.Platform;

namespace AgHaritasi.App.Hub;

/// <summary>
/// Tek kapı, iki yüz: bu bilgisayardan gelen arayüzü, ev ağından gelen yalnızca katılma sayfasını görür.
/// </summary>
public static class HubServer
{
    private const int MaxPeers = 64;

    public static async Task<int> RunAsync(bool window)
    {
        if (window && await RunningAsync() is { } running) { Shell.OpenWindow(running); return 0; }
        var port = Web.FreePort(8790);
        var key = Environment.GetEnvironmentVariable("AGHARITASI_ANAHTAR") is { Length: > 0 } k && !window ? k : Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(24));
        await using var hub = new HubCore();
        await using var app = Web.Build(port);
        app.Run(c => HandleAsync(c, hub, port, key));
        await app.StartAsync();
        Store.Write("calisan.json", new InstanceFile(Environment.ProcessId, port, key), Json.Default.InstanceFile);
        hub.Start(port);
        var url = $"http://127.0.0.1:{port}/?k={key}";
        if (window)
        {
            Shell.OpenWindow(url);
            await UntilClosedAsync(hub, app.Lifetime.ApplicationStopping);
        }
        else
        {
            Console.WriteLine(url);
            await app.WaitForShutdownAsync();
        }
        try { File.Delete(Path.Combine(Store.Folder, "calisan.json")); } catch (IOException) { }
        using var limit = new CancellationTokenSource(2000);
        await app.StopAsync(limit.Token);
        return 0;
    }

    /// <summary>Pencere kapanınca program da kapanır; arkada kalmaz. Yenileme gibi kısa kopmalar için biraz bekler.</summary>
    private static async Task UntilClosedAsync(HubCore hub, CancellationToken stopping)
    {
        bool seen = false;
        for (var idle = 0; idle < (seen ? 12 : 600) && !stopping.IsCancellationRequested;)
        {
            await Task.Delay(1000, CancellationToken.None);
            if (hub.Windows > 0) { seen = true; idle = 0; } else idle++;
        }
    }

    /// <summary>Program zaten açıksa ikinci kez başlatma, onun penceresini aç.</summary>
    private static async Task<string?> RunningAsync()
    {
        if (Store.Read("calisan.json", Json.Default.InstanceFile) is not { } i) return null;
        using var http = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(2) };
        try { return await http.GetStringAsync($"http://127.0.0.1:{i.Port}/canli?k={i.Key}") == "AgHaritasi" ? $"http://127.0.0.1:{i.Port}/?k={i.Key}" : null; }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { return null; }
    }

    private static async Task HandleAsync(HttpContext c, HubCore hub, int port, string key)
    {
        var path = c.Request.Path.Value ?? "/";
        if (path == "/hiz") { await hub.Runner.HandleSpeedAsync(c); return; }
        if (Web.IsLocal(c)) await LocalAsync(c, hub, path, "ag" + port, key);
        else if (Web.HostIsAddress(c) && hub.OnMyNetwork(Web.Remote(c))) await HomeAsync(c, hub, port, path);
        else await Web.TextAsync(c, 403, "Bu adres yalnızca ev ağından açılır.");
    }

    private static bool Same(string? a, string b) => a is not null && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));

    private static async Task LocalAsync(HttpContext c, HubCore hub, string path, string cookie, string key)
    {
        var byQuery = Same(c.Request.Query["k"], key);
        if (path == "/canli") { await Web.TextAsync(c, byQuery ? 200 : 403, byQuery ? "AgHaritasi" : ""); return; }
        if (path == "/" && byQuery)
        {
            c.Response.Cookies.Append(cookie, key, new CookieOptions { HttpOnly = true, SameSite = SameSiteMode.Strict, Path = "/", IsEssential = true });
            c.Response.Redirect("/");
            return;
        }
        if (!Same(c.Request.Cookies[cookie], key)) { await Web.TextAsync(c, 403, "Ağ Haritası'nı programın kendisinden aç."); return; }
        if (path == "/ui")
        {
            if (!c.WebSockets.IsWebSocketRequest || !Web.SameOrigin(c)) { c.Response.StatusCode = 400; return; }
            using var wire = new Wire<UiCommand, UiMessage>(await c.WebSockets.AcceptWebSocketAsync(), Json.Default.UiCommand, Json.Default.UiMessage, 1024 * 1024);
            using var watch = hub.Watch(m => wire.SendAsync(m));
            while (await wire.ReadAsync(c.RequestAborted) is { } command)
                _ = Task.Run(async () => { if (await hub.RunAsync(command) is { } reply) await wire.SendAsync(new UiMessage { Reply = reply }); });
            return;
        }
        if (!await Web.FileAsync(c, path == "/" ? "/index.html" : path)) await Web.TextAsync(c, 404, "Yok");
    }

    private static async Task HomeAsync(HttpContext c, HubCore hub, int port, string path)
    {
        switch (path)
        {
            case "/katilim": await JoinAsync(c, hub); return;
            case "/indir": await DownloadAsync(c, hub, port); return;
            case "/" or "/katil": if (await Web.FileAsync(c, "/katil.html")) return; break;
            case "/katil.js" or "/katil.css": if (await Web.FileAsync(c, path)) return; break;
            default: if (path.StartsWith("/assets/", StringComparison.Ordinal) && await Web.FileAsync(c, path)) return; break;
        }
        await Web.TextAsync(c, 404, "Yok");
    }

    private static async Task JoinAsync(HttpContext c, HubCore hub)
    {
        if (!c.WebSockets.IsWebSocketRequest || !Web.SameOrigin(c)) { c.Response.StatusCode = 400; return; }
        using var wire = new Wire<PeerMessage, PeerMessage>(await c.WebSockets.AcceptWebSocketAsync(), Json.Default.PeerMessage, Json.Default.PeerMessage, 64 * 1024);
        using var hello = CancellationTokenSource.CreateLinkedTokenSource(c.RequestAborted);
        hello.CancelAfter(10_000);
        if ((await wire.ReadAsync(hello.Token))?.Hello is not { Kind: PeerKind.Program or PeerKind.Browser } h) return;
        var ua = c.Request.Headers.UserAgent.ToString();
        var peer = new RemotePeer(wire)
        {
            DeviceId = "", Ip = Web.Remote(c),
            Hello = h with { Name = Cut(h.Name, 60), UserAgent = Cut(ua, 300), HttpPort = Port(h.HttpPort), TcpPort = Port(h.TcpPort), Kind = h.Kind == PeerKind.Program && (h.TcpPort == 0 || h.HttpPort == 0) ? PeerKind.Browser : h.Kind },
        };
        if (hub.Peers >= MaxPeers || await hub.JoinAsync(peer) is not { } me)
        {
            await wire.SendAsync(new PeerMessage { Refused = peer.Ip.ToString() == hub.LanAddress ? "Burası uygulamanın çalıştığı bilgisayar; o zaten ölçülüyor. Bu sayfayı başka bir cihazda aç." : "Şu an katılınamıyor. Uygulamadaki tarama bitince yeniden dene." });
            return;
        }
        try
        {
            await wire.SendAsync(new PeerMessage { Welcome = new(me.DeviceId, me.Name, Environment.MachineName) });
            while (await wire.ReadAsync(c.RequestAborted) is { } m) peer.Receive(m);
        }
        finally { hub.Leave(peer); }
    }

    private static string? Cut(string? s, int n) => string.IsNullOrWhiteSpace(s) ? null : s.Trim()[..Math.Min(n, s.Trim().Length)];
    private static int Port(int p) => p is > 1023 and < 65536 ? p : 0;

    /// <summary>İndirilen dosyanın adında merkezin adresi vardır; öteki bilgisayarda çift tıklamak yeter, ayar istemez.</summary>
    private static async Task DownloadAsync(HttpContext c, HubCore hub, int port)
    {
        if (HubCore.AgentFile is not { } file) { await Web.TextAsync(c, 404, "Bu bilgisayardan program indirilemiyor. Tarayıcı sayfasıyla katılabilirsin."); return; }
        c.Response.ContentType = "application/octet-stream";
        c.Response.Headers.ContentDisposition = $"attachment; filename=\"AgHaritasi-katil-{hub.LanAddress}-{c.Request.Host.Port ?? port}.exe\"";
        await c.Response.SendFileAsync(file, c.RequestAborted);
    }
}
