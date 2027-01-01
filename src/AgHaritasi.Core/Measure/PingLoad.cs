using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace AgHaritasi.Core.Measure;

public sealed record PingLoadResult(double Mbps, int PacketBytes, int Window, double LossPercent, double LoadedMs);

/// <summary>
/// Karşı tarafa hiçbir şey kurmadan hız ölçer: giderek artan sayıda büyük ping yollar, geri dönen veriyi sayar.
/// Sonuç yankının hızıdır: aynı veri aynı anda hem gider hem döner. Wi-Fi'da ikisi aynı havayı paylaştığı için hattın hızı bunun
/// iki katına yakındır; o çeviriyi Echo yapar. Cihaz ping'i yavaş yanıtlıyorsa gerçek hız daha da yüksektir, bu yüzden arayüzde
/// hep "en az" diye gösterilir.
/// </summary>
public static class PingLoad
{
    // Büyük paketler işlemciyi az yorar ama parçalanır; küçük cihazların çoğu parçalı ping'i birleştiremez.
    private static readonly int[] Sizes = [32000, 8000, 1400];

    public static async Task<PingStats?> IdleAsync(IPAddress ip, int count, CancellationToken ct, int intervalMs = 60)
    {
        var times = new List<double>(count);
        var ttl = 0;
        var buffer = new byte[32];
        using var ping = new Ping();
        for (var i = 0; i < count; i++)
        {
            ct.ThrowIfCancellationRequested();
            var t = Stopwatch.GetTimestamp();
            try
            {
                var r = await ping.SendPingAsync(ip, TimeSpan.FromMilliseconds(1000), buffer, null, ct).ConfigureAwait(false);
                if (r.Status == IPStatus.Success)
                {
                    times.Add(Stopwatch.GetElapsedTime(t).TotalMilliseconds);
                    if (r.Options is { Ttl: > 0 } o) ttl = o.Ttl;
                }
                else if (times.Count == 0 && i >= 2) return null; // üç kez sustu: ping'e kapalı say
            }
            catch (Exception e) when (e is PingException or SocketException) { if (times.Count == 0 && i >= 2) return null; }
            await Task.Delay(intervalMs, ct).ConfigureAwait(false);
        }
        if (times.Count == 0) return null;
        times.RemoveAt(0); // ilk ping ARP çözümünü ve uykudan uyanmayı da içerir
        if (times.Count == 0) return null;
        var sorted = times.Order().ToList();
        var jitter = times.Zip(times.Skip(1), (a, b) => Math.Abs(a - b)).DefaultIfEmpty(0).Average();
        return new PingStats(Round(At(sorted, 0.5)), Round(At(sorted, 0.9)), Round(jitter), count, times.Count + 1, ttl);
    }

    public static async Task<PingLoadResult?> RunAsync(IPAddress ip, Action<double>? live, CancellationToken ct)
    {
        PingLoadResult? best = null;
        foreach (var size in Sizes)
        {
            if (!await RespondsAsync(ip, size, ct).ConfigureAwait(false)) continue;
            var r = await RampAsync(ip, size, live, ct).ConfigureAwait(false);
            if (best is null || r.Mbps > best.Mbps) best = r;
            if (r.LossPercent < 5) break; // temiz sonuç; daha küçük paketle yormaya gerek yok
        }
        return best is { Mbps: > 0 } ? best with { Mbps = Round(best.Mbps) } : null;
    }

    private static async Task<bool> RespondsAsync(IPAddress ip, int size, CancellationToken ct)
    {
        var ok = 0;
        var payload = Payload(size);
        using var ping = new Ping();
        for (var i = 0; i < 4 && ok < 2; i++)
        {
            ct.ThrowIfCancellationRequested();
            if (await OneAsync(ping, ip, payload, 700, ct).ConfigureAwait(false) is not null) ok++;
        }
        return ok >= 2;
    }

    private static async Task<PingLoadResult> RampAsync(IPAddress ip, int size, Action<double>? live, CancellationToken ct)
    {
        (double Mbps, int Window) best = (0, 1);
        var flat = 0;
        for (var w = 1; w <= (size > 1400 ? 64 : 128); w *= 2)
        {
            var s = await StageAsync(ip, size, w, 450, live, ct).ConfigureAwait(false);
            if (s.Loss > 8) break;
            flat = s.Mbps > best.Mbps * 1.06 ? 0 : flat + 1;
            // Küçük artış da artıştır: ilk düzlükte kalmak dolmamış hattı ölçerdi.
            if (s.Mbps > best.Mbps) best = (s.Mbps, w);
            if (flat == 2) break;
        }
        // En iyi pencerede uzun ölçüm: rapor edilen budur.
        var final = await StageAsync(ip, size, best.Window, 2200, live, ct).ConfigureAwait(false);
        return new PingLoadResult(final.Mbps, size, best.Window, Round(final.Loss), Round(final.Ms));
    }

    private static async Task<(double Mbps, double Loss, double Ms)> StageAsync(IPAddress ip, int size, int window, int ms, Action<double>? live, CancellationToken ct)
    {
        var payload = Payload(size);
        long bytes = 0;
        int sent = 0, lost = 0, received = 0;
        double sumMs = 0;
        var sumLock = new Lock();
        var start = Stopwatch.GetTimestamp();
        var until = TimeSpan.FromMilliseconds(ms);
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var workers = Enumerable.Range(0, window).Select(_ => Task.Run(async () =>
        {
            using var ping = new Ping();
            while (Stopwatch.GetElapsedTime(start) < until && !stop.IsCancellationRequested)
            {
                Interlocked.Increment(ref sent);
                var t = await OneAsync(ping, ip, payload, 1000, stop.Token).ConfigureAwait(false);
                if (t is null) { if (!stop.IsCancellationRequested && Stopwatch.GetElapsedTime(start) < until + TimeSpan.FromSeconds(1)) Interlocked.Increment(ref lost); continue; }
                if (Stopwatch.GetElapsedTime(start) > until) continue; // süre bitince dönenler sayılmaz
                Interlocked.Add(ref bytes, size + 8);
                lock (sumLock) { sumMs += t.Value; received++; }
            }
        }, CancellationToken.None)).ToArray();
        try
        {
            while (Stopwatch.GetElapsedTime(start) < until)
            {
                await Task.Delay(100, ct).ConfigureAwait(false);
                var elapsed = Math.Max(0.05, Stopwatch.GetElapsedTime(start).TotalSeconds);
                live?.Invoke(Interlocked.Read(ref bytes) * 8 / elapsed / 1e6);
            }
        }
        finally
        {
            await stop.CancelAsync().ConfigureAwait(false);
            await Task.WhenAll(workers).ConfigureAwait(false);
        }
        var seconds = until.TotalSeconds;
        return (bytes * 8 / seconds / 1e6, sent == 0 ? 100 : 100.0 * lost / sent, received == 0 ? 0 : sumMs / received);
    }

    private static async Task<double?> OneAsync(Ping ping, IPAddress ip, byte[] payload, int timeout, CancellationToken ct)
    {
        var t = Stopwatch.GetTimestamp();
        try
        {
            var r = await ping.SendPingAsync(ip, TimeSpan.FromMilliseconds(timeout), payload, null, ct).ConfigureAwait(false);
            // Bazı cihazlar büyük ping'i kısaltıp döndürür; o zaman veri gerçekten taşınmamıştır.
            return r.Status == IPStatus.Success && r.Buffer.Length == payload.Length ? Stopwatch.GetElapsedTime(t).TotalMilliseconds : null;
        }
        catch (Exception e) when (e is PingException or SocketException || (e is OperationCanceledException && ct.IsCancellationRequested)) { return null; }
    }

    private static readonly Dictionary<int, byte[]> Payloads = [];
    private static byte[] Payload(int size)
    {
        lock (Payloads)
        {
            if (Payloads.TryGetValue(size, out var p)) return p;
            p = new byte[size];
            new Random(7).NextBytes(p);
            return Payloads[size] = p;
        }
    }

    private static double At(List<double> s, double q) => s[Math.Min(s.Count - 1, (int)(s.Count * q))];
    private static double Round(double v) => v < 10 ? Math.Round(v, 2) : Math.Round(v, 1);
}
