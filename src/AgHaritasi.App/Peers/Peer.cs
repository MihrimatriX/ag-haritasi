using System.Collections.Concurrent;
using System.Net;

namespace AgHaritasi.App.Peers;

/// <summary>Ölçüme katılan bir uç: bu bilgisayar, programı çalıştıran bir bilgisayar ya da sayfası açık bir tarayıcı.</summary>
public abstract class Peer
{
    public required string DeviceId { get; set; }
    public required PeerHello Hello { get; init; }
    public required IPAddress Ip { get; init; }
    public bool Program => Hello.Kind != PeerKind.Browser;
    public abstract Task<OrderResult> RunAsync(Order order, Action? ready, Action<double>? live, Action<RtcSignal>? signal, CancellationToken ct);
    public virtual Task SignalAsync(RtcSignal signal) => Task.CompletedTask;
}

public sealed class LocalPeer(OrderRunner runner) : Peer
{
    public override Task<OrderResult> RunAsync(Order order, Action? ready, Action<double>? live, Action<RtcSignal>? signal, CancellationToken ct) => runner.RunAsync(order, ready, live, ct);
}

public sealed class RemotePeer(Wire<PeerMessage, PeerMessage> wire) : Peer
{
    private sealed record Pending(TaskCompletionSource<OrderResult> Done, Action? Ready, Action<double>? Live, Action<RtcSignal>? Signal);
    private readonly ConcurrentDictionary<int, Pending> _open = new();

    public override async Task<OrderResult> RunAsync(Order order, Action? ready, Action<double>? live, Action<RtcSignal>? signal, CancellationToken ct)
    {
        var p = new Pending(new(TaskCreationOptions.RunContinuationsAsynchronously), ready, live, signal);
        _open[order.No] = p;
        try
        {
            if (!await wire.SendAsync(new PeerMessage { Order = order }, ct)) return new OrderResult { No = order.No, Error = "Cihazın bağlantısı kesildi" };
            return await p.Done.Task.WaitAsync(TimeSpan.FromSeconds(order.Job == Job.Ping ? 45 : 24), ct);
        }
        catch (TimeoutException) { await CancelAsync(order.No); return new OrderResult { No = order.No, Error = "Cihaz yanıt vermedi" }; }
        catch (OperationCanceledException) { await CancelAsync(order.No); throw; }
        finally { _open.TryRemove(order.No, out _); }
    }

    private Task CancelAsync(int no) => wire.SendAsync(new PeerMessage { Order = new Order { No = no, Job = Job.Cancel } });

    public override Task SignalAsync(RtcSignal signal) => wire.SendAsync(new PeerMessage { Rtc = signal });

    public void Receive(PeerMessage m)
    {
        if (m.Ready is { } no && _open.TryGetValue(no, out var a)) a.Ready?.Invoke();
        if (m.Live is { } l && double.IsFinite(l.Mbps) && _open.TryGetValue(l.No, out var b)) b.Live?.Invoke(l.Mbps);
        if (m.Rtc is { } s && _open.TryGetValue(s.No, out var c)) c.Signal?.Invoke(s);
        if (m.Result is { } r && _open.TryGetValue(r.No, out var d)) d.Done.TrySetResult(r with { Mbps = r.Mbps is { } v && double.IsFinite(v) && v is >= 0 and < 100_000 ? v : null });
    }

    public void Lost() { foreach (var p in _open.Values) p.Done.TrySetResult(new OrderResult { Error = "Cihazın bağlantısı kesildi" }); }
}
