using System.Net.WebSockets;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;

namespace AgHaritasi.App.Peers;

/// <summary>JSON iletileri taşıyan WebSocket. Yazma sırası korunur, büyük ileti reddedilir.</summary>
public sealed class Wire<TIn, TOut>(WebSocket ws, JsonTypeInfo<TIn> read, JsonTypeInfo<TOut> write, int limit) : IDisposable where TIn : class
{
    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task<bool> SendAsync(TOut message, CancellationToken ct = default)
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes(message, write);
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(8000);
        try
        {
            await _gate.WaitAsync(cts.Token);
            try
            {
                if (ws.State != WebSocketState.Open) return false;
                await ws.SendAsync(bytes.AsMemory(), WebSocketMessageType.Text, true, cts.Token);
                return true;
            }
            finally { _gate.Release(); }
        }
        catch (Exception e) when (e is WebSocketException or OperationCanceledException or ObjectDisposedException or IOException) { return false; }
    }

    /// <summary>Bağlantı kapanınca boş döner.</summary>
    public async Task<TIn?> ReadAsync(CancellationToken ct)
    {
        var buffer = new byte[8192];
        while (true)
        {
            using var all = new MemoryStream();
            try
            {
                ValueWebSocketReceiveResult r;
                do
                {
                    r = await ws.ReceiveAsync(buffer.AsMemory(), ct);
                    if (r.MessageType != WebSocketMessageType.Text) return null;
                    all.Write(buffer, 0, r.Count);
                    if (all.Length > limit) return null;
                } while (!r.EndOfMessage);
            }
            catch (Exception e) when (e is WebSocketException or OperationCanceledException or IOException) { return null; }
            try { if (JsonSerializer.Deserialize(all.GetBuffer().AsSpan(0, (int)all.Length), read) is { } m) return m; }
            catch (JsonException) { } // bozuk iletiyi atla
        }
    }

    public void Dispose() { _gate.Dispose(); ws.Dispose(); }
}
