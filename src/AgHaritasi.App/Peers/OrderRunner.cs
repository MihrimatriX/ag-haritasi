using System.Buffers;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using AgHaritasi.Core.Measure;
using AgHaritasi.Core.Net;

namespace AgHaritasi.App.Peers;

/// <summary>Ölçüm işlerini yapan taraf. Merkezin kendisi de, öteki bilgisayarlardaki program da bunu kullanır.</summary>
public sealed class OrderRunner(SpeedServer tcp, Func<LocalNetwork?> network)
{
    private const int Wait = 8;
    private readonly ConcurrentDictionary<Guid, Gate> _gates = new();

    private sealed class Gate(Order order, Action<double>? live, CancellationToken ct)
    {
        public readonly Order Order = order;
        public readonly CancellationToken Ct = ct;
        public readonly FlowMeter Meter = new(Flow.Warmup, order.Seconds, live);
        public readonly TaskCompletionSource Opened = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly TaskCompletionSource Finished = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public int Open, Seen;
        public long Start;
    }

    public async Task<OrderResult> RunAsync(Order o, Action? ready, Action<double>? live, CancellationToken ct)
    {
        try
        {
            return await (o.Job switch
            {
                Job.TcpListen or Job.TcpConnect => TcpAsync(o, ready, live, ct),
                Job.WsListen => WsAsync(o, ready, live, ct),
                Job.Ping => PingAsync(o, live, ct),
                _ => Task.FromResult(Fail(o, "Bu iş bu cihazda yapılamıyor")),
            });
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception e) when (e is SocketException or IOException or WebSocketException or FormatException) { return Fail(o, "Bağlantı koptu"); }
    }

    private static OrderResult Fail(Order o, string why) => new() { No = o.No, Error = why };

    /// <summary>Yalnızca kendi ev ağındaki bir adrese ölçüm yapılır; dışarıya asla.</summary>
    private bool Allowed(string? ip, out IPAddress address)
    {
        address = IPAddress.None;
        if (!IPAddress.TryParse(ip, out var a) || a.AddressFamily != AddressFamily.InterNetwork) return false;
        address = a;
        return Ipv4.IsPrivate(a) && network()?.Contains(a) == true;
    }

    private async Task<OrderResult> TcpAsync(Order o, Action? ready, Action<double>? live, CancellationToken ct)
    {
        var token = Guid.Parse(o.Token!);
        Socket[]? sockets;
        if (o.Job == Job.TcpListen)
        {
            tcp.Expect(token, Flow.Streams);
            ready?.Invoke();
            sockets = await tcp.WaitAsync(token, Flow.Streams, TimeSpan.FromSeconds(Wait), ct);
            if (sockets is null) return Fail(o, "Karşı cihaz bağlanamadı");
        }
        else
        {
            if (!Allowed(o.Ip, out var ip)) return Fail(o, "Adres bu ağda değil");
            try { sockets = await SpeedServer.ConnectAsync(new IPEndPoint(ip, o.Port), network()?.Address, token, Flow.Streams, TimeSpan.FromSeconds(4), ct); }
            catch (Exception e) when (e is SocketException || (e is OperationCanceledException && !ct.IsCancellationRequested)) { return Fail(o, "Karşı cihaza bağlanılamadı"); }
        }
        try
        {
            using var stop = ct.Register(() => Flow.Close(sockets));
            if (o.Send)
            {
                await Flow.SendAsync(sockets, o.Seconds, ct);
                await DrainAsync(sockets, ct);
                return new OrderResult { No = o.No };
            }
            var r = await Flow.ReceiveAsync(sockets, o.Seconds, live, ct);
            ct.ThrowIfCancellationRequested();
            return r is null ? Fail(o, "Veri akmadı") : new OrderResult { No = o.No, Mbps = r.Mbps };
        }
        finally { Flow.Close(sockets); }
    }

    /// <summary>Alan uç kapatana kadar bekle; yoksa yoldaki son veri kesilir.</summary>
    private static async Task DrainAsync(Socket[] sockets, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(3000);
        var one = new byte[1];
        foreach (var s in sockets)
        {
            try { await s.ReceiveAsync(one.AsMemory(), SocketFlags.None, cts.Token); }
            catch (Exception e) when (e is SocketException or ObjectDisposedException || (e is OperationCanceledException && !ct.IsCancellationRequested)) { }
        }
    }

    private async Task<OrderResult> PingAsync(Order o, Action<double>? live, CancellationToken ct)
    {
        if (!Allowed(o.Ip, out var ip)) return Fail(o, "Adres bu ağda değil");
        var idle = await PingLoad.IdleAsync(ip, 8, ct);
        if (idle is null) return Fail(o, "Ping'e yanıt vermiyor");
        var r = await PingLoad.RunAsync(ip, live, ct);
        return r is null ? new OrderResult { No = o.No, IdleMs = idle.Median, Error = "Büyük ping'lere yanıt vermiyor" }
            : new OrderResult { No = o.No, Mbps = r.Mbps, IdleMs = idle.Median, LoadedMs = r.LoadedMs, LossPercent = r.LossPercent };
    }

    // ---- Tarayıcıyla ölçüm: tarayıcı buradaki /hiz adresine WebSocket açar ----

    private async Task<OrderResult> WsAsync(Order o, Action? ready, Action<double>? live, CancellationToken ct)
    {
        var token = Guid.Parse(o.Token!);
        var gate = new Gate(o, live, ct);
        if (!_gates.TryAdd(token, gate)) return Fail(o, "Anahtar kullanılmış");
        try
        {
            ready?.Invoke();
            try { await gate.Opened.Task.WaitAsync(TimeSpan.FromSeconds(Wait), ct); }
            catch (TimeoutException) { return Fail(o, "Tarayıcı bağlanamadı"); }
            try { await gate.Finished.Task.WaitAsync(TimeSpan.FromSeconds(Flow.Warmup + o.Seconds + 5), ct); }
            catch (TimeoutException) { }
            if (o.Send) return new OrderResult { No = o.No };
            return gate.Meter.Result() is { } r ? new OrderResult { No = o.No, Mbps = r.Mbps } : Fail(o, "Veri akmadı");
        }
        finally { _gates.TryRemove(token, out _); }
    }

    public async Task HandleSpeedAsync(HttpContext ctx)
    {
        if (!ctx.WebSockets.IsWebSocketRequest || !Guid.TryParse(ctx.Request.Query["k"], out var token) || !_gates.TryGetValue(token, out var gate) || Interlocked.Increment(ref gate.Seen) > 4)
        { ctx.Response.StatusCode = 404; return; }
        using var ws = await ctx.WebSockets.AcceptWebSocketAsync();
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(gate.Ct, ctx.RequestAborted);
        Interlocked.Increment(ref gate.Open);
        Interlocked.CompareExchange(ref gate.Start, Stopwatch.GetTimestamp(), 0);
        gate.Opened.TrySetResult();
        byte[]? rented = null;
        try
        {
            if (gate.Order.Send)
            {
                var total = Flow.Warmup + gate.Order.Seconds + 0.4;
                while (ws.State == WebSocketState.Open && Stopwatch.GetElapsedTime(gate.Start).TotalSeconds < total)
                    await ws.SendAsync(Flow.Noise.AsMemory(0, 64 * 1024), WebSocketMessageType.Binary, true, cts.Token);
            }
            else
            {
                rented = ArrayPool<byte>.Shared.Rent(256 * 1024);
                var mem = rented.AsMemory(0, 256 * 1024);
                while (ws.State == WebSocketState.Open && !gate.Meter.Expired)
                {
                    var r = await ws.ReceiveAsync(mem, cts.Token);
                    if (r.MessageType == WebSocketMessageType.Close) break;
                    gate.Meter.Add(r.Count);
                }
            }
            using var bye = new CancellationTokenSource(1500);
            await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, bye.Token);
        }
        catch (Exception e) when (e is WebSocketException or OperationCanceledException or IOException) { }
        finally
        {
            if (rented is not null) ArrayPool<byte>.Shared.Return(rented);
            if (Interlocked.Decrement(ref gate.Open) == 0) gate.Finished.TrySetResult();
        }
    }
}
