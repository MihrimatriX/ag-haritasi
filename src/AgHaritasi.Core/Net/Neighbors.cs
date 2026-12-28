using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using AgHaritasi.Core.Identify;

// Windows parçaları yalnızca System32'den yüklenir; programın yanına bırakılmış bir dosya araya giremez.
[assembly: DefaultDllImportSearchPaths(DllImportSearchPath.System32)]

namespace AgHaritasi.Core.Net;

public sealed record Neighbor(IPAddress Ip, string Mac, bool Fresh);

/// <summary>
/// Ağdaki cihazları ARP ile bulur. Ping'i kapatan cihaz bile ARP'a yanıt vermek zorundadır.
/// Yönetici izni gerekmez: her adrese boş bir UDP paketi yollanır, adresi işletim sistemi çözer, biz tablosunu okuruz.
/// </summary>
public static class Neighbors
{
    public static async Task PokeAsync(LocalNetwork net, IReadOnlyList<IPAddress> hosts, CancellationToken ct)
    {
        using var s = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp) { Blocking = false };
        try { s.Bind(new IPEndPoint(net.Address, 0)); } catch (SocketException) { }
        var one = new byte[1];
        for (var i = 0; i < hosts.Count; i++)
        {
            try { s.SendTo(one, new IPEndPoint(hosts[i], 9)); } // 9: "discard", karşıda bir şey tetiklemez
            catch (SocketException) { }
            if (i % 32 == 31) await Task.Delay(15, ct); // ARP kuyruğunu taşırmadan
        }
    }

    public static IReadOnlyList<Neighbor> Read(LocalNetwork net)
    {
        var all = OperatingSystem.IsWindows() ? Windows(net.Index) : Linux(net.AdapterName);
        return [.. all.Where(n => net.Contains(n.Ip) && !n.Ip.Equals(net.Address)).DistinctBy(n => n.Ip)];
    }

    /// <summary>Tabloda duran ama yanıt vermeyen adres gerçekten orada mı? Eski kaydı silip yeniden sorar.</summary>
    public static string? Resolve(LocalNetwork net, IPAddress ip)
    {
        if (!OperatingSystem.IsWindows()) return Read(net).FirstOrDefault(n => n.Ip.Equals(ip) && n.Fresh)?.Mac;
        var row = new IpNetRow2 { Address = SockAddr(ip), InterfaceIndex = (uint)net.Index };
        try { return ResolveIpNetEntry2(ref row, IntPtr.Zero) == 0 ? row.Mac() : null; }
        catch (EntryPointNotFoundException) { return null; }
    }

    private static List<Neighbor> Linux(string adapter)
    {
        // /proc/self/net/arp: IP, HW type, Flags, HW address, Mask, Device. 0x2 bayrağı "çözüldü" demek.
        var list = new List<Neighbor>();
        if (!File.Exists("/proc/self/net/arp")) return list;
        foreach (var line in File.ReadLines("/proc/self/net/arp").Skip(1))
        {
            var c = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (c.Length < 6 || c[5] != adapter || !IPAddress.TryParse(c[0], out var ip)) continue;
            if ((Convert.ToInt32(c[2], 16) & 2) == 0 || MacAddress.Normalize(c[3]) is not { } mac) continue;
            list.Add(new Neighbor(ip, mac, true));
        }
        return list;
    }

    private static unsafe List<Neighbor> Windows(int index)
    {
        var list = new List<Neighbor>();
        if (GetIpNetTable2(2 /* AF_INET */, out var table) != 0) return list;
        try
        {
            var count = *(uint*)table;
            var rows = (IpNetRow2*)(table + 8);
            for (var i = 0u; i < count; i++)
            {
                ref var r = ref rows[i];
                if (index != 0 && r.InterfaceIndex != index) continue;
                if (r.State is < 2 or > 6 || r.Mac() is not { } mac) continue; // 0: ulaşılamıyor, 1: çözülmedi
                if ((Convert.ToByte(mac[..2], 16) & 1) != 0) continue; // çok noktaya yayın
                var a = new IPAddress(new ReadOnlySpan<byte>((byte*)Unsafe(ref r.Address) + 4, 4));
                list.Add(new Neighbor(a, mac, r.State == 5));
            }
        }
        finally { FreeMibTable(table); }
        return list;

        static void* Unsafe(ref SockAddrInet a) => System.Runtime.CompilerServices.Unsafe.AsPointer(ref a);
    }

    private static unsafe SockAddrInet SockAddr(IPAddress ip)
    {
        var s = new SockAddrInet();
        *(ushort*)s.Data = 2;
        ip.TryWriteBytes(new Span<byte>(s.Data + 4, 4), out _);
        return s;
    }

    [StructLayout(LayoutKind.Sequential, Size = 28)]
    private unsafe struct SockAddrInet { public fixed byte Data[28]; }

    [StructLayout(LayoutKind.Explicit, Size = 88)]
    private unsafe struct IpNetRow2 // MIB_IPNET_ROW2
    {
        [FieldOffset(0)] public SockAddrInet Address;
        [FieldOffset(28)] public uint InterfaceIndex;
        [FieldOffset(32)] public ulong InterfaceLuid;
        [FieldOffset(40)] public fixed byte PhysicalAddress[32];
        [FieldOffset(72)] public uint PhysicalAddressLength;
        [FieldOffset(76)] public int State;
        [FieldOffset(80)] public byte Flags;
        [FieldOffset(84)] public uint ReachabilityTime;

        public string? Mac()
        {
            if (PhysicalAddressLength != 6) return null;
            fixed (byte* p = PhysicalAddress) return MacAddress.FromBytes(new ReadOnlySpan<byte>(p, 6));
        }
    }

    [DllImport("iphlpapi.dll")] private static extern uint GetIpNetTable2(ushort family, out IntPtr table);
    [DllImport("iphlpapi.dll")] private static extern void FreeMibTable(IntPtr table);
    [DllImport("iphlpapi.dll")] private static extern uint ResolveIpNetEntry2(ref IpNetRow2 row, IntPtr source);
}
