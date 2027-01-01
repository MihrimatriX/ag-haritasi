using AgHaritasi.App.Platform;
using AgHaritasi.App.Peers;
using AgHaritasi.Core;
using AgHaritasi.Core.Net;
using AgHaritasi.Core.Topology;

namespace AgHaritasi.App.Hub;

/// <summary>Ölçüm sırası. Aynı anda tek ölçüm yapılır; iki ölçüm birbirinin hızını yemesin.</summary>
public sealed partial class HubCore
{
    private const double Seconds = 3;
    /// <summary>Her çift ayrı ölçüldüğü için sayı hızla büyür; fazlası kullanıcı isteyince ölçülür.</summary>
    private const int AutoPairPeers = 8;
    private const int KeepPerPair = 20;

    private sealed record Pair(string A, string B);

    private readonly LinkedList<Pair> _plan = new();
    private readonly SemaphoreSlim _work = new(0, 1);
    /// <summary>Bu oturumda ölçülen çiftler ve en son hangi yöntemle ölçüldükleri.</summary>
    private readonly Dictionary<Pair, MeasureMethod> _measured = [];
    private CancellationTokenSource? _testCts;
    private TestView? _current;
    private volatile bool _testing;
    private int _done, _orderNo;
    private DateTimeOffset? _nextRepeat;

    private void SignalWork() { try { _work.Release(); } catch (SemaphoreFullException) { } }

    /// <summary>Kendiliğinden ölçülecek çiftler: önce modeme olan yollar, sonra cihazların kendi arası.</summary>
    private List<Pair> AllPairs()
    {
        var online = _devices.Where(d => d.Online).ToDictionary(d => d.Id);
        var gateway = online.Values.FirstOrDefault(d => d.IsGateway);
        var peers = _peers.Where(p => online.ContainsKey(p.DeviceId)).DistinctBy(p => p.DeviceId).ToList();
        var self = peers.FirstOrDefault(p => p is LocalPeer);
        var list = new List<Pair>();
        if (gateway is not null) list.AddRange(peers.Where(p => p.Program).Select(p => new Pair(p.DeviceId, gateway.Id)));
        if (self is not null)
        {
            list.AddRange(peers.Where(p => p != self).Select(p => new Pair(self.DeviceId, p.DeviceId)));
            list.AddRange(online.Values.Where(d => !d.IsSelf && !d.IsGateway && d.Ping is not null && peers.All(p => p.DeviceId != d.Id)).Select(d => new Pair(self.DeviceId, d.Id)));
        }
        var others = peers.Where(p => p != self).Take(AutoPairPeers).ToList();
        for (var i = 0; i < others.Count; i++)
            for (var j = i + 1; j < others.Count; j++)
                list.Add(others[i].Program ? new(others[i].DeviceId, others[j].DeviceId) : new(others[j].DeviceId, others[i].DeviceId));
        return list;
    }

    private void PlanMissing() => Plan(p => !(_measured.TryGetValue(p, out var had) || _measured.TryGetValue(new(p.B, p.A), out had)) || Better(p, had));
    private void PlanAll() => Plan(_ => true);

    /// <summary>Çift artık daha doğru bir yöntemle ölçülebiliyor mu? Ping ölçümü sürerken telefon katılmış olabilir.</summary>
    private bool Better(Pair p, MeasureMethod had) => Route(p.A, p.B) is { } now && now.Method < had;

    private static bool Same(Pair p, string a, string b) => (p.A == a && p.B == b) || (p.A == b && p.B == a);

    private void Plan(Func<Pair, bool> want)
    {
        lock (_lock)
        {
            if (_plan.Count == 0 && !_testing) _done = 0;
            var added = false;
            foreach (var p in AllPairs().Where(want))
            {
                if (_plan.Any(x => Same(x, p.A, p.B))) continue;
                if (_current is { } c && Same(p, c.FromId, c.ToId) && !Better(p, c.Method)) continue;
                _plan.AddLast(p);
                added = true;
            }
            if (added) SignalWork();
            ScheduleRepeat();
        }
        Changed();
    }

    private UiReply? PlanOne(string a, string b)
    {
        lock (_lock)
        {
            if (Route(a, b) is null) return new("olc", false, "Bu iki cihaz arasında ölçüm için en az birinde program ya da katılma sayfası açık olmalı.");
            if (_current is { } c && ((c.FromId == a && c.ToId == b) || (c.FromId == b && c.ToId == a))) return null;
            _plan.Remove(new Pair(a, b));
            _plan.Remove(new Pair(b, a));
            if (_plan.Count == 0 && !_testing) _done = 0;
            _plan.AddFirst(new Pair(a, b));
            SignalWork();
        }
        Changed();
        return null;
    }

    private void ScheduleRepeat() => _nextRepeat = _settings is { Auto: true, RepeatMinutes: > 0 } ? DateTimeOffset.Now.AddMinutes(_settings.RepeatMinutes) : null;

    private void ClearPlan() { _plan.Clear(); _measured.Clear(); _testCts?.Cancel(); }

    private void StopTests()
    {
        lock (_lock) { _plan.Clear(); _testCts?.Cancel(); }
        Changed();
    }

    private async Task TestLoopAsync()
    {
        try
        {
            while (true)
            {
                await _work.WaitAsync(_stop.Token);
                while (true)
                {
                    Pair pair;
                    (Peer From, Peer? To, Device Target, MeasureMethod Method)? route;
                    lock (_lock)
                    {
                        if (_plan.First is not { } first) break;
                        pair = first.Value;
                        _plan.RemoveFirst();
                        route = Route(pair.A, pair.B);
                        if (route is null) continue;
                        _testCts = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
                        _testing = true;
                    }
                    try
                    {
                        var (from, to, target, method) = route.Value;
                        var m = await MeasureAsync(from, to, target, method, _testCts.Token);
                        lock (_lock)
                        {
                            _measured[pair] = route.Value.Method;
                            _done++;
                            _file.Measurements.Add(m);
                            // Her çiftin son ölçümleri kalır; dosya büyümez.
                            foreach (var extra in _file.Measurements.Where(x => SamePair(x, m)).SkipLast(KeepPerPair).ToList()) _file.Measurements.Remove(extra);
                        }
                        Save();
                    }
                    catch (OperationCanceledException) when (!_stop.IsCancellationRequested) { }
                    catch (Exception e) when (e is not OperationCanceledException)
                    {
                        Store.Note("ölçüm", e);
                        lock (_lock)
                        {
                            _measured[pair] = route.Value.Method;
                            _done++;
                            _file.Measurements.Add(new Measurement { Id = Guid.NewGuid().ToString("N")[..12], FromId = pair.A, ToId = pair.B, Method = route.Value.Method, At = DateTimeOffset.Now, Error = "Ölçüm tamamlanamadı" });
                        }
                    }
                    finally
                    {
                        lock (_lock) { _current = null; _testing = false; _testCts.Dispose(); _testCts = null; }
                        Changed();
                    }
                    await Task.Delay(250, _stop.Token);
                }
            }
        }
        catch (OperationCanceledException) { }
    }

    private static bool SamePair(Measurement x, Measurement y) => (x.FromId == y.FromId && x.ToId == y.ToId) || (x.FromId == y.ToId && x.ToId == y.FromId);

    /// <summary>
    /// Her çiftin gösterilecek ölçümü: son bir gün içindeki en güvenilir yöntem, eşitlikte en yenisi. Program kapandıktan sonra yapılan
    /// ping ölçümü, birkaç saat önceki gerçek ölçümün yerini almasın. Son deneme başarısızsa notu düşülür.
    /// </summary>
    private List<Measurement> Latest(IReadOnlyList<Device> online)
    {
        var ids = online.Select(d => d.Id).ToHashSet();
        return [.. _file.Measurements.Where(m => ids.Contains(m.FromId) && ids.Contains(m.ToId))
            .GroupBy(m => string.CompareOrdinal(m.FromId, m.ToId) < 0 ? (m.FromId, m.ToId) : (m.ToId, m.FromId))
            .Select(g => Pick([.. g]))];
    }

    internal static Measurement Pick(IReadOnlyList<Measurement> all)
    {
        var last = all.MaxBy(m => m.At)!;
        var good = all.Where(m => m.Error is null && last.At - m.At < TimeSpan.FromDays(1)).OrderBy(m => m.Method switch { MeasureMethod.PingLoad => 2, MeasureMethod.WebRtc => 1, _ => 0 }).ThenByDescending(m => m.At).FirstOrDefault();
        return good is null || good.Id == last.Id ? last : last.Error is null ? good : good with { Note = "Son deneme başarısız: " + last.Error };
    }

    /// <summary>İki uç arasında kullanılabilecek en iyi yöntem. Boşsa ölçülemez.</summary>
    private (Peer From, Peer? To, Device Target, MeasureMethod Method)? Route(string a, string b)
    {
        var pa = _peers.LastOrDefault(p => p.DeviceId == a);
        var pb = _peers.LastOrDefault(p => p.DeviceId == b);
        var da = _devices.FirstOrDefault(d => d.Id == a && d.Online);
        var db = _devices.FirstOrDefault(d => d.Id == b && d.Online);
        if (da is null || db is null || a == b) return null;
        return (pa, pb) switch
        {
            ({ Program: true }, { Program: true }) => (pa, pb, db, MeasureMethod.Tcp),
            ({ Program: true }, { }) => (pa, pb, db, MeasureMethod.Browser),
            ({ }, { Program: true }) => (pb, pa, da, MeasureMethod.Browser),
            ({ }, { }) => pa.Hello.Rtc && pb.Hello.Rtc ? (pa, pb, db, MeasureMethod.WebRtc) : null,
            ({ Program: true }, null) => (pa, null, db, MeasureMethod.PingLoad),
            (null, { Program: true }) => (pb, null, da, MeasureMethod.PingLoad),
            _ => null,
        };
    }

    private async Task<Measurement> MeasureAsync(Peer from, Peer? to, Device target, MeasureMethod method, CancellationToken ct)
    {
        var m = new Measurement { Id = Guid.NewGuid().ToString("N")[..12], FromId = from.DeviceId, ToId = target.Id, Method = method, At = DateTimeOffset.Now, IdleMs = from is LocalPeer ? target.Ping?.Median : null };
        Show(true);
        if (to is null)
        {
            IReadOnlyList<Link> links;
            lock (_lock) links = Links([.. _devices.Where(d => d.Online)]).Links;
            var r = await from.RunAsync(new Order { No = Next(), Job = Job.Ping, Ip = target.Ip }, null, v => Live(true, Echo.Between(links, m.FromId, m.ToId, v)), null, ct);
            return m with { ForwardMbps = r.Mbps, BackwardMbps = r.Mbps, IdleMs = r.IdleMs ?? m.IdleMs, LoadedMs = r.LoadedMs, LossPercent = r.LossPercent, Error = r.Error };
        }
        var forward = await OneWayAsync(true);
        // İlk yön kurulamadıysa ikincisi de kurulamaz; kullanıcıyı bekletme.
        if (forward.Error is not null && forward.Mbps is null) return m with { Error = forward.Error };
        Show(false);
        var backward = await OneWayAsync(false);
        return m with { ForwardMbps = forward.Mbps, BackwardMbps = backward.Mbps, Note = backward.Error };

        void Show(bool f) { lock (_lock) _current = new TestView(m.FromId, m.ToId, method, f); Changed(); }
        void Live(bool f, double v) => _ = SendAllAsync(new UiMessage { Live = new TestLive(m.FromId, m.ToId, f, Math.Round(v, 1)) });

        Task<OrderResult> OneWayAsync(bool f) => method switch
        {
            MeasureMethod.Tcp => TcpAsync(from, to, f, v => Live(f, v), ct),
            MeasureMethod.Browser => WsAsync(from, to, f, v => Live(f, v), ct),
            _ => RtcAsync(from, to, f, v => Live(f, v), ct),
        };
    }

    private int Next() => Interlocked.Increment(ref _orderNo);

    /// <summary>
    /// Biri dinler, öteki bağlanır. Güvenlik duvarı bir yönü kapatmış olabilir: olmazsa roller değişir, verinin yönü aynı kalır.
    /// Merkez dinleyen olmayı yeğler, çünkü izin büyük olasılıkla ona verilmiştir.
    /// </summary>
    private async Task<OrderResult> TcpAsync(Peer from, Peer to, bool forward, Action<double> live, CancellationToken ct)
    {
        var listener = to is LocalPeer ? to : from;
        var r = await TryAsync(listener, listener == from ? to : from);
        return r.Mbps is null && r.Error is not null ? await TryAsync(listener == from ? to : from, listener) : r;

        Task<OrderResult> TryAsync(Peer a, Peer b)
        {
            var sender = forward ? from : to;
            var token = Guid.NewGuid().ToString("N");
            return DuetAsync(a, new Order { No = Next(), Job = Job.TcpListen, Token = token, Send = a == sender, Seconds = Seconds },
                b, new Order { No = Next(), Job = Job.TcpConnect, Token = token, Send = b == sender, Seconds = Seconds, Ip = a.Ip.ToString(), Port = a.Hello.TcpPort }, live, false, ct);
        }
    }

    private Task<OrderResult> WsAsync(Peer program, Peer browser, bool forward, Action<double> live, CancellationToken ct)
    {
        var token = Guid.NewGuid().ToString("N");
        return DuetAsync(program, new Order { No = Next(), Job = Job.WsListen, Token = token, Send = forward, Seconds = Seconds },
            browser, new Order { No = Next(), Job = Job.WsConnect, Token = token, Send = !forward, Seconds = Seconds, Ip = program.Ip.ToString(), Port = program.Hello.HttpPort }, live, false, ct);
    }

    private Task<OrderResult> RtcAsync(Peer from, Peer to, bool forward, Action<double> live, CancellationToken ct) =>
        DuetAsync(to, new Order { No = Next(), Job = Job.Rtc, Send = !forward, Seconds = Seconds }, from, new Order { No = Next(), Job = Job.Rtc, Send = forward, Offer = true, Seconds = Seconds }, live, true, ct);

    /// <summary>İki uca birbirini tamamlayan işleri verir; sonuç veriyi alan ucun saydığıdır.</summary>
    private static async Task<OrderResult> DuetAsync(Peer first, Order one, Peer second, Order two, Action<double> live, bool relay, CancellationToken ct)
    {
        using var pair = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var ready = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var a = first.RunAsync(one, () => ready.TrySetResult(), one.Send ? null : live, !relay ? null : RelayFrom(first, second, two.No), pair.Token);
        await Task.WhenAny(ready.Task, a, Task.Delay(5000, ct));
        ct.ThrowIfCancellationRequested();
        if (a.IsCompleted) return Named(await a);
        if (!ready.Task.IsCompleted) { await pair.CancelAsync(); await Quiet(a); return new OrderResult { Error = "Cihaz yanıt vermedi" }; }
        var b = second.RunAsync(two, null, two.Send ? null : live, !relay ? null : RelayFrom(second, first, one.No), pair.Token);
        var (receiver, sender) = one.Send ? (b, a) : (a, b);
        // Yollayan uç baştan hata verirse alan ucu boşuna bekletme.
        if (await Task.WhenAny(receiver, sender) == sender && (await Quiet(sender))?.Error is { } early)
        {
            await pair.CancelAsync();
            await Quiet(receiver);
            ct.ThrowIfCancellationRequested();
            return new OrderResult { Error = early };
        }
        var result = Named(await receiver);
        if (result.Error is not null) await pair.CancelAsync();
        await Task.WhenAny(Quiet(sender), Task.Delay(4000, CancellationToken.None));
        if (!sender.IsCompleted) { await pair.CancelAsync(); await Quiet(sender); }
        ct.ThrowIfCancellationRequested();
        return result;

        static OrderResult Named(OrderResult r) => r.Mbps is null && r.Error is null ? r with { Error = "Ölçüm tamamlanamadı" } : r;
        static Action<RtcSignal> RelayFrom(Peer sender, Peer receiver, int receiverNo) => s => _ = receiver.SignalAsync(Relay.Rewrite(s, sender.Ip) with { No = receiverNo });
    }

    private static async Task<OrderResult?> Quiet(Task<OrderResult> t) { try { return await t; } catch (OperationCanceledException) { return null; } }
}
