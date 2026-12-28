using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;

namespace AgHaritasi.Core.Identify;

/// <summary>MAC adresinin ilk hanelerinden üreticiyi bulur (IEEE kayıtları, uygulamaya gömülü).</summary>
public static class Vendors
{
    private sealed record Table(int Digits, ulong[] Keys, ushort[] Names);
    private static readonly Lazy<(string[] Names, Table[] Tables)> Db = new(Load);

    public static string? Lookup(string? mac)
    {
        if (MacAddress.Normalize(mac) is not { } m || MacAddress.IsRandom(m)) return null;
        var hex = m.Replace(":", "");
        var (names, tables) = Db.Value;
        for (var i = tables.Length - 1; i >= 0; i--) // en uzun önek önce
        {
            var t = tables[i];
            var at = Array.BinarySearch(t.Keys, Convert.ToUInt64(hex[..t.Digits], 16));
            if (at >= 0) return names[t.Names[at]];
        }
        return null;
    }

    private static (string[], Table[]) Load()
    {
        using var raw = typeof(Vendors).Assembly.GetManifestResourceStream("oui.bin")!;
        using var br = new BrotliStream(raw, CompressionMode.Decompress);
        using var ms = new MemoryStream();
        br.CopyTo(ms);
        var b = ms.GetBuffer().AsSpan(0, (int)ms.Length);
        var p = 0;
        var names = new string[ReadInt(b, ref p)];
        for (var i = 0; i < names.Length; i++)
        {
            var len = b[p++];
            names[i] = Encoding.UTF8.GetString(b.Slice(p, len));
            p += len;
        }
        var tables = new List<Table>();
        foreach (var digits in (int[])[6, 7, 9])
        {
            var n = ReadInt(b, ref p);
            var keys = new ulong[n];
            var idx = new ushort[n];
            for (var i = 0; i < n; i++, p += 8) keys[i] = BinaryPrimitives.ReadUInt64LittleEndian(b[p..]);
            for (var i = 0; i < n; i++, p += 2) idx[i] = BinaryPrimitives.ReadUInt16LittleEndian(b[p..]);
            tables.Add(new Table(digits, keys, idx));
        }
        return (names, [.. tables]);
    }

    private static int ReadInt(ReadOnlySpan<byte> b, ref int p)
    {
        var v = BinaryPrimitives.ReadInt32LittleEndian(b[p..]);
        p += 4;
        return v;
    }
}

public static class MacAddress
{
    /// <summary>Her yazımı "AA:BB:CC:DD:EE:FF" yapar; geçersizse ya da sıfırsa null.</summary>
    public static string? Normalize(string? s)
    {
        if (s is null) return null;
        Span<char> hex = stackalloc char[12];
        var n = 0;
        foreach (var c in s)
        {
            if (char.IsAsciiHexDigit(c)) { if (n == 12) return null; hex[n++] = char.ToUpperInvariant(c); }
            else if (c is not (':' or '-' or '.' or ' ')) return null;
        }
        if (n != 12) return null;
        var t = new string(hex);
        if (t is "000000000000" or "FFFFFFFFFFFF") return null;
        return string.Join(':', Enumerable.Range(0, 6).Select(i => t.Substring(i * 2, 2)));
    }

    public static string? FromBytes(ReadOnlySpan<byte> b) => b.Length < 6 ? null : Normalize(Convert.ToHexString(b[..6]));

    /// <summary>Yerel yönetilen adres: telefonların gizlilik için ürettiği rastgele MAC'ler böyledir.</summary>
    public static bool IsRandom(string mac) => (Convert.ToByte(mac[..2], 16) & 0b10) != 0;

    /// <summary>
    /// İki MAC aynı kutudan mı çıkmış? Üreticiler tek cihazın LAN ve radyo adreslerini ardışık verir,
    /// bazen de ilk baytın yerel bitini değiştirir. İlk bayt dışındaki farka bakarız.
    /// </summary>
    public static bool SameBox(string? a, string? b)
    {
        if (Normalize(a) is not { } x || Normalize(b) is not { } y) return false;
        if (x == y) return true;
        static long Low(string m) => Convert.ToInt64(m.Replace(":", "")[6..], 16);
        if (x[3..8] != y[3..8]) return false;
        if (((Convert.ToByte(x[..2], 16) ^ Convert.ToByte(y[..2], 16)) & 0x01) != 0) return false;
        return Math.Abs(Low(x) - Low(y)) <= 16;
    }
}
