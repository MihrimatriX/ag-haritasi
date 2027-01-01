using System.Collections.Concurrent;
using System.Net;
using System.Net.WebSockets;
using System.Text.Json;
using System.Text.RegularExpressions;
using AgHaritasi.App.Hub;
using AgHaritasi.App.Peers;
using AgHaritasi.App.Platform;
using AgHaritasi.Core;
using AgHaritasi.Core.Measure;
using AgHaritasi.Core.Net;

namespace AgHaritasi.App.Agent;

/// <summary>
/// Öteki bilgisayarlarda çalışan yüz. Merkeze kendisi bağlanır, ölçüm işlerini yapar, penceresi kapatılınca ya da merkez on dakika
/// bulunamayınca kapanır. Kuruluma, yönetici iznine, ayara gerek duymaz.
/// </summary>
public static partial class AgentProgram
{
    private static AgentStatus _status = new(false, "", null, null, null);

    /// <summary>"AgHaritasi-katil-192.168.1.20-8790 (1).exe" gibi bir addan merkezin adresi.</summary>
    public static Uri? HubFromFileName(string? path) =>
        path is not null && Address().Match(Path.GetFileName(path.Replace('\\', '/'))) is { Success: true } m ? HubFrom($"http://{m.Groups[1].Value}:{m.Groups[2].Value}") : null;

    /// <summary>Yalnızca ev ağındaki bir adres kabul edilir.</summary>
    public static Uri? HubFrom(string? text) =>
        Uri.TryCreate(text, UriKind.Absolute, out var u) && u.Scheme == "http" && IPAddress.TryParse(u.Host, out var ip) && Ipv4.IsPrivate(ip) ? new Uri($"http://{ip}:{u.Port}/") : null;

    [GeneratedRegex(@"katil-(\d+\.\d+\.\d+\.\d+)-(\d+)", RegexOptions.IgnoreCase)] private static partial Regex Address();

    public static async Task<int> RunAsync(Uri hub, bool window)
    {
        var hubIp = IPAddress.Parse(hub.Host);
        LocalNetwork? net = null;
        await using var tcp = new SpeedServer();
        var runner = new OrderRunner(tcp, () => net);
        var port = Web.FreePort(8791);
        using var quit = new CancellationTokenSource();
        await using var app = Web.Build(port);
        app.Run(async c =>
        {
            var path = c.Request.Path.Value ?? "/";
            if (path == "/hiz") { await runner.HandleSpeedAsync(c); return; }
            if (!Web.IsLocal(c)) { await Web.TextAsync(c, 403, ""); return; }
            if (path == "/durum") { Volatile.Write(ref _seen, Environment.TickCount64); await c.Response.WriteAsJsonAsync(_status, Json.Default.AgentStatus); return; }
            if (path == "/kapat" && c.Request.Method == "POST" && Web.SameOrigin(c)) { await Web.TextAsync(c, 200, ""); quit.CancelAfter(300); return; }
            if (!await Web.FileAsync(c, path == "/" ? "/program.html" : path)) await Web.TextAsync(c, 404, "Yok");
        });
        await app.StartAsync();
        app.Lifetime.ApplicationStopping.Register(quit.Cancel);
        _status = _status with { Hub = hub.Authority };
        if (window) { Shell.OpenWindow($"http://127.0.0.1:{port}/"); _ = UntilWindowClosedAsync(quit); }

        var lastSeen = Environment.TickCount64;
        while (!quit.IsCancellationRequested && Environment.TickCount64 - lastSeen < 600_000)
        {
            net = LocalNetwork.FindAll().FirstOrDefault(n => n.Contains(hubIp));
            if (net is null) _status = _status with { Connected = false, Error = "Bu bilgisayar, uygulamanın çalıştığı bilgisayarla aynı ev ağında değil." };
            else if (await StayAsync(hub, net, port, tcp.Port, runner, quit.Token)) lastSeen = Environment.TickCount64;
            try { await Task.Delay(3000, quit.Token); } catch (OperationCanceledException) { }
        }
        using var limit = new CancellationTokenSource(1500);
        await app.StopAsync(limit.Token);
        return 0;
    }

    private static long _seen;

    /// <summary>Durum penceresi kapatılırsa ölçüme katılmayı da bırak; arkada görünmez bir program kalmasın.</summary>
    private static async Task UntilWindowClosedAsync(CancellationTokenSource quit)
    {
        try
        {
            while (Volatile.Read(ref _seen) == 0) await Task.Delay(1000, quit.Token);
            for (var missed = 0; missed < 20;) // arka plandaki pencereler seyrek sorar
            {
                var before = Volatile.Read(ref _seen);
                await Task.Delay(6000, quit.Token);
                missed = Volatile.Read(ref _seen) == before ? missed + 1 : 0;
            }
            await quit.CancelAsync();
        }
        catch (OperationCanceledException) { }
    }

    private static async Task<bool> StayAsync(Uri hub, LocalNetwork net, int httpPort, int tcpPort, OrderRunner runner, CancellationToken ct)
    {
        using var ws = new ClientWebSocket();
        ws.Options.Proxy = null;
        ws.Options.KeepAliveInterval = TimeSpan.FromSeconds(15);
        ws.Options.KeepAliveTimeout = TimeSpan.FromSeconds(20);
        try
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
            limit.CancelAfter(5000);
            await ws.ConnectAsync(new Uri($"ws://{hub.Authority}/katilim"), limit.Token);
        }
        catch (Exception e) when (e is WebSocketException or OperationCanceledException)
        {
            _status = _status with { Connected = false, Error = "Uygulamaya ulaşılamıyor. Öteki bilgisayarda Ağ Haritası açık mı?" };
            return false;
        }
        using var wire = new Wire<PeerMessage, PeerMessage>(ws, Json.Default.PeerMessage, Json.Default.PeerMessage, 256 * 1024);
        await wire.SendAsync(new PeerMessage { Hello = new PeerHello { Kind = PeerKind.Program, Name = Environment.MachineName, Version = HubCore.Version, HttpPort = httpPort, TcpPort = tcpPort, Adapter = await Task.Run(() => Adapter.Read(net), ct) } }, ct);
        var jobs = new ConcurrentDictionary<int, CancellationTokenSource>();
        while (await wire.ReadAsync(ct) is { } m)
        {
            if (m.Refused is { } why) { _status = _status with { Connected = false, Error = why }; return false; }
            if (m.Welcome is { } w) _status = _status with { Connected = true, Name = w.Name, Hub = w.HubName, Error = null };
            if (m.Order is not { } o) continue;
            if (o.Job == Job.Cancel)
            {
                if (jobs.TryGetValue(o.No, out var running))
                    try { await running.CancelAsync(); } catch (ObjectDisposedException) { }
                continue;
            }
            if (o.Seconds is < 0 or > 15 || jobs.Count >= 4) continue; // bir ölçüm uzun sürmez; tuhaf isteği yapma
            var cts = jobs[o.No] = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _ = Task.Run(async () =>
            {
                try
                {
                    _status = _status with { LiveMbps = 0 };
                    var r = await runner.RunAsync(o, () => _ = wire.SendAsync(new PeerMessage { Ready = o.No }), v =>
                    {
                        _status = _status with { LiveMbps = Math.Round(v, 1) };
                        _ = wire.SendAsync(new PeerMessage { Live = new PeerLive(o.No, Math.Round(v, 1)) });
                    }, cts.Token);
                    await wire.SendAsync(new PeerMessage { Result = r });
                }
                catch (OperationCanceledException) { }
                finally { _status = _status with { LiveMbps = null }; jobs.TryRemove(o.No, out _); cts.Dispose(); }
            }, CancellationToken.None);
        }
        foreach (var j in jobs.Values)
            try { await j.CancelAsync(); } catch (ObjectDisposedException) { }
        _status = _status with { Connected = false, Error = "Uygulama kapandı. Yeniden açılırsa kendiliğinden bağlanır." };
        return true;
    }
}
