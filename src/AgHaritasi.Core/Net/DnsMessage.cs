using System.Buffers.Binary;
using System.Net;
using System.Text;

namespace AgHaritasi.Core.Net;

public sealed record DnsRecord(string Name, ushort Type, string? Target, IPAddress? Address, IReadOnlyList<string> Texts, int Port);

/// <summary>mDNS, LLMNR ve ters DNS için gereken kadar DNS: soru yaz, yanıt oku.</summary>
public static class DnsMessage
{
    public const ushort A = 1, Ptr = 12, Txt = 16, Srv = 33;

    public static byte[] Query(ushort id, IEnumerable<(string Name, ushort Type)> questions, bool recursion, bool unicastReply = false)
    {
        var body = new List<byte>(256);
        var n = 0;
        foreach (var (name, type) in questions)
        {
            foreach (var label in name.TrimEnd('.').Split('.'))
            {
                var b = Encoding.UTF8.GetBytes(label);
                if (b.Length is 0 or > 63) throw new ArgumentException("Geçersiz DNS adı", nameof(questions));
                body.Add((byte)b.Length);
                body.AddRange(b);
            }
            body.Add(0);
            body.AddRange([(byte)(type >> 8), (byte)type, (byte)(unicastReply ? 0x80 : 0), 1]);
            n++;
        }
        byte[] head = [(byte)(id >> 8), (byte)id, (byte)(recursion ? 1 : 0), 0, (byte)(n >> 8), (byte)n, 0, 0, 0, 0, 0, 0];
        return [.. head, .. body];
    }

    /// <summary>Bozuk paket hata fırlatmaz, okunabilen kayıtlar döner.</summary>
    public static IReadOnlyList<DnsRecord> Parse(ReadOnlySpan<byte> msg)
    {
        var list = new List<DnsRecord>();
        if (msg.Length < 12) return list;
        try
        {
            int qd = U16(msg, 4), rr = U16(msg, 6) + U16(msg, 8) + U16(msg, 10), p = 12;
            for (var i = 0; i < qd; i++) { ReadName(msg, ref p); p += 4; }
            for (var i = 0; i < rr && p < msg.Length; i++)
            {
                var name = ReadName(msg, ref p);
                var type = U16(msg, p);
                var len = U16(msg, p + 8);
                p += 10;
                var data = p;
                p += len;
                if (p > msg.Length) break;
                string? target = null;
                IPAddress? addr = null;
                List<string> texts = [];
                var port = 0;
                switch (type)
                {
                    case Ptr: { var q = data; target = ReadName(msg, ref q); break; }
                    case Srv: { var q = data + 6; port = U16(msg, data + 4); target = ReadName(msg, ref q); break; }
                    case A when len == 4: addr = new IPAddress(msg.Slice(data, 4)); break;
                    case Txt:
                        for (var q = data; q < p;)
                        {
                            var l = msg[q++];
                            if (q + l > p) break;
                            if (l > 0) texts.Add(Encoding.UTF8.GetString(msg.Slice(q, l)));
                            q += l;
                        }
                        break;
                }
                list.Add(new DnsRecord(name, type, target, addr, texts, port));
            }
        }
        catch (Exception e) when (e is IndexOutOfRangeException or ArgumentOutOfRangeException) { }
        return list;
    }

    public static string ReverseName(IPAddress ip) => string.Join('.', ip.GetAddressBytes().Reverse()) + ".in-addr.arpa";

    private static ushort U16(ReadOnlySpan<byte> m, int at) => BinaryPrimitives.ReadUInt16BigEndian(m[at..]);

    private static string ReadName(ReadOnlySpan<byte> m, ref int p)
    {
        var sb = new StringBuilder();
        var q = p;
        var jumped = false;
        for (var hops = 0; hops < 64; hops++)
        {
            var len = m[q++];
            if (len == 0) break;
            if ((len & 0xC0) == 0xC0)
            {
                var to = (len & 0x3F) << 8 | m[q++];
                if (!jumped) p = q;
                jumped = true;
                q = to;
                continue;
            }
            if (sb.Length > 0) sb.Append('.');
            sb.Append(Encoding.UTF8.GetString(m.Slice(q, len)));
            q += len;
        }
        if (!jumped) p = q;
        return sb.ToString();
    }
}
