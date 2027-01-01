using System.Buffers;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;

namespace AgHaritasi.Core.Measure;

/// <summary>Bir akış ölçümünün sonucu. Hız her zaman veriyi alan uçta, ısınma süresi atılarak hesaplanır.</summary>
public sealed record FlowResult(double Mbps, double Low, double High, double Seconds);

/// <summary>Alınan baytları 100 ms'lik dilimlere yazar.</summary>
public sealed class FlowMeter(double warmupSeconds, double seconds, Action<double>? live = null)
{
    private const double Slice = 0.1;
    private readonly long[] _slices = new long[(int)Math.Ceiling((warmupSeconds + seconds) / Slice) + 20];
    private long _start, _lastLive;

    public void Add(int bytes)
    {
        var now = Stopwatch.GetTimestamp();
        var start = Interlocked.CompareExchange(ref _start, now, 0);
        if (start == 0) start = now;
        var i = (int)(Stopwatch.GetElapsedTime(start, now).TotalSeconds / Slice);
        if (i >= 0 && i < _slices.Length) Interlocked.Add(ref _slices[i], bytes);
        if (live is null) return;
        var last = Interlocked.Read(ref _lastLive);
        if (i > last + 1 && Interlocked.CompareExchange(ref _lastLive, i, last) == last)
        {
            var to = Math.Min(i, _slices.Length);
            var from = Math.Max(0, to - 5);
            if (to > from) live(Sum(from, to) * 8 / ((to - from) * Slice) / 1e6);
        }
    }

    public bool Expired => _start != 0 && Stopwatch.GetElapsedTime(_start).TotalSeconds >= warmupSeconds + seconds;

    public FlowResult? Result()
    {
        if (_start == 0) return null;
        var first = Math.Clamp((int)Math.Round(warmupSeconds / Slice), 0, _slices.Length);
        var last = Math.Clamp(first + (int)Math.Round(seconds / Slice), first, _slices.Length);
        // Bağlantı erken kapandıysa boş kuyruğu sayma.
        while (last > first + 5 && _slices[last - 1] == 0) last--;
        if (last - first < 5 || Sum(first, last) == 0) return null;
        // Tek dilimler oynak: en düşük ve en yüksek, yarım saniyelik ortalamalardan.
        var halves = new List<double>();
        for (var i = first; i + 5 <= last; i += 5) halves.Add(Sum(i, i + 5) * 8 / 0.5 / 1e6);
        var span = (last - first) * Slice;
        return new FlowResult(Math.Round(Sum(first, last) * 8 / span / 1e6, 1), Math.Round(halves.Min(), 1), Math.Round(halves.Max(), 1), Math.Round(span, 1));
    }

    private double Sum(int a, int b)
    {
        long s = 0;
        var start = Math.Clamp(a, 0, _slices.Length);
        var end = Math.Clamp(b, start, _slices.Length);
        for (var i = start; i < end; i++) s += Interlocked.Read(ref _slices[i]);
        return s;
    }
}

/// <summary>Veri bağlantılarını kabul eder. Bilmediği anahtarla gelen bağlantı hemen kapatılır.</summary>
public sealed class SpeedServer : IAsyncDisposable
{
    public const int HeaderSize = 24;
    private static ReadOnlySpan<byte> Magic => "AGH1"u8;
    private readonly TcpListener _listener;
    private readonly CancellationTokenSource _stop = new();
    private readonly ConcurrentDictionary<Guid, Pending> _pending = new();
    private readonly Task _loop;

    private sealed class Pending(int streams)
    {
        public readonly Socket?[] Sockets = new Socket?[streams];
        public int Count;
        public bool Closed;
        public readonly TaskCompletionSource<Socket[]> Ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    public SpeedServer(int port = 0)
    {
        _listener = new TcpListener(IPAddress.Any, port);
        _listener.Start(64);
        Port = ((IPEndPoint)_listener.LocalEndpoint).Port;
        _loop = Task.Run(AcceptAsync);
    }

    public int Port { get; }

    /// <summary>Bu anahtarla gelecek bağlantıları bekler. Süre dolarsa boş döner.</summary>
    public async Task<Socket[]?> WaitAsync(Guid token, int streams, TimeSpan timeout, CancellationToken ct)
    {
        var p = _pending.GetOrAdd(token, _ => new Pending(streams));
        try { return await p.Ready.Task.WaitAsync(timeout, ct).ConfigureAwait(false); }
        catch (TimeoutException) { return null; }
        finally
        {
            _pending.TryRemove(token, out _);
            lock (p)
            {
                if (!p.Ready.Task.IsCompletedSuccessfully)
                {
                    p.Closed = true;
                    foreach (var s in p.Sockets) s?.Dispose();
                }
            }
        }
    }

    /// <summary>Karşı uç bağlanmadan önce anahtarı tanıt.</summary>
    public void Expect(Guid token, int streams) => _pending.TryAdd(token, new Pending(streams));

    private async Task AcceptAsync()
    {
        while (!_stop.IsCancellationRequested)
        {
            Socket s;
            try { s = await _listener.AcceptSocketAsync(_stop.Token).ConfigureAwait(false); }
            catch (Exception e) when (e is OperationCanceledException or ObjectDisposedException) { return; }
            catch (SocketException) { continue; }
            _ = Task.Run(() => GreetAsync(s));
        }
    }

    private async Task GreetAsync(Socket s)
    {
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
            cts.CancelAfter(3000);
            var head = new byte[HeaderSize];
            for (var n = 0; n < head.Length;)
            {
                var k = await s.ReceiveAsync(head.AsMemory(n), SocketFlags.None, cts.Token).ConfigureAwait(false);
                if (k == 0) { s.Dispose(); return; }
                n += k;
            }
            var index = head[20];
            if (!head.AsSpan(0, 4).SequenceEqual(Magic) || !_pending.TryGetValue(new Guid(head.AsSpan(4, 16)), out var p) || index >= p.Sockets.Length)
            { s.Dispose(); return; }
            lock (p)
            {
                if (p.Closed || p.Sockets[index] is not null) { s.Dispose(); return; }
                p.Sockets[index] = s;
                if (++p.Count == p.Sockets.Length) p.Ready.TrySetResult(p.Sockets!);
            }
        }
        catch (Exception e) when (e is SocketException or OperationCanceledException) { s.Dispose(); }
    }

    public static async Task<Socket[]> ConnectAsync(IPEndPoint to, IPAddress? from, Guid token, int streams, TimeSpan timeout, CancellationToken ct)
    {
        var sockets = new Socket[streams];
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(timeout);
        try
        {
            for (var i = 0; i < streams; i++)
            {
                var s = sockets[i] = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
                if (from is not null) s.Bind(new IPEndPoint(from, 0));
                await s.ConnectAsync(to, cts.Token).ConfigureAwait(false);
                byte[] head = [.. Magic, .. token.ToByteArray(), (byte)i, 0, 0, 0];
                await s.SendAsync(head, SocketFlags.None, cts.Token).ConfigureAwait(false);
            }
            return sockets;
        }
        catch { foreach (var s in sockets) s?.Dispose(); throw; }
    }

    public async ValueTask DisposeAsync()
    {
        await _stop.CancelAsync().ConfigureAwait(false);
        _listener.Dispose();
        await _loop.ConfigureAwait(false);
        _stop.Dispose();
    }
}

public static class Flow
{
    public const int Streams = 4;
    public const double Warmup = 1.0;
    private const int Chunk = 256 * 1024;

    /// <summary>Sıkıştırılamayan veri: sıkıştıran bir tünel sonucu şişirmesin.</summary>
    public static readonly byte[] Noise = MakeNoise();
    private static byte[] MakeNoise() { var b = new byte[Chunk]; new Random(42).NextBytes(b); return b; }

    public static async Task SendAsync(Socket[] sockets, double seconds, CancellationToken ct)
    {
        var start = Stopwatch.GetTimestamp();
        var total = Warmup + seconds + 0.4; // alan uç süreyi ilk bayttan sayar; kuyruğu biraz uzun tut
        await Task.WhenAll(sockets.Select(s => Task.Run(async () =>
        {
            try
            {
                while (Stopwatch.GetElapsedTime(start).TotalSeconds < total) await s.SendAsync(Noise, SocketFlags.None, ct).ConfigureAwait(false);
                s.Shutdown(SocketShutdown.Send);
            }
            catch (Exception e) when (e is SocketException or ObjectDisposedException) { }
        }, ct))).ConfigureAwait(false);
    }

    public static async Task<FlowResult?> ReceiveAsync(Socket[] sockets, double seconds, Action<double>? live, CancellationToken ct)
    {
        var meter = new FlowMeter(Warmup, seconds, live);
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(Warmup + seconds + 4));
        await Task.WhenAll(sockets.Select(s => Task.Run(async () =>
        {
            var buf = ArrayPool<byte>.Shared.Rent(Chunk);
            try
            {
                while (!meter.Expired)
                {
                    var n = await s.ReceiveAsync(buf.AsMemory(), SocketFlags.None, cts.Token).ConfigureAwait(false);
                    if (n == 0) break;
                    meter.Add(n);
                }
            }
            catch (Exception e) when (e is SocketException || (e is OperationCanceledException && !ct.IsCancellationRequested)) { }
            finally { ArrayPool<byte>.Shared.Return(buf); }
        }, ct))).ConfigureAwait(false);
        return meter.Result();
    }

    public static void Close(Socket[]? sockets)
    {
        if (sockets is null) return;
        foreach (var s in sockets) { try { s.LingerState = new LingerOption(true, 0); } catch (Exception e) when (e is SocketException or ObjectDisposedException) { } s.Dispose(); }
    }
}
