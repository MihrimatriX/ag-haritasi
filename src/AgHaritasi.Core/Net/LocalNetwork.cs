using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace AgHaritasi.Core.Net;

/// <summary>Bu bilgisayarın bağlı olduğu bir ev ağı.</summary>
public sealed record LocalNetwork(string AdapterId, string AdapterName, IPAddress Address, int PrefixLength, IPAddress Gateway, string? Mac, bool IsWifi, long SpeedMbps, int Index, string? AdapterModel = null)
{
    public string Cidr => $"{Ipv4.FromUInt(Ipv4.ToUInt(Address) & Ipv4.Mask(PrefixLength))}/{PrefixLength}";

    /// <summary>Taranacak adresler. Ağ çok büyükse yalnızca kendi 256'lık parçamız taranır.</summary>
    public IReadOnlyList<IPAddress> Hosts()
    {
        var prefix = PrefixLength < 22 ? 24 : Math.Min(PrefixLength, 30);
        var start = Ipv4.ToUInt(Address) & Ipv4.Mask(prefix);
        var count = 1u << (32 - prefix);
        var list = new List<IPAddress>((int)count);
        for (var i = 1u; i < count - 1; i++) list.Add(Ipv4.FromUInt(start + i));
        return list;
    }

    public bool Contains(IPAddress ip) =>
        ip.AddressFamily == AddressFamily.InterNetwork &&
        (Ipv4.ToUInt(ip) & Ipv4.Mask(PrefixLength)) == (Ipv4.ToUInt(Address) & Ipv4.Mask(PrefixLength));

    /// <summary>Kullanılabilir ağlar, en olası olan başta. VPN ve sanal kartlar ağ geçidi olmadığı için elenir.</summary>
    public static IReadOnlyList<LocalNetwork> FindAll()
    {
        var preferred = PreferredSource();
        var found = new List<LocalNetwork>();
        foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (nic.OperationalStatus != OperationalStatus.Up) continue;
            if (nic.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel or NetworkInterfaceType.Ppp) continue;
            IPInterfaceProperties props;
            int index;
            try { props = nic.GetIPProperties(); index = props.GetIPv4Properties()?.Index ?? 0; }
            catch (NetworkInformationException) { continue; }
            var gateway = props.GatewayAddresses.Select(g => g.Address)
                .FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork && !a.Equals(IPAddress.Any));
            if (gateway is null) continue;
            foreach (var u in props.UnicastAddresses)
            {
                if (u.Address.AddressFamily != AddressFamily.InterNetwork || !Ipv4.IsPrivate(u.Address)) continue;
                var prefix = PrefixOf(u);
                var net = new LocalNetwork(nic.Id, nic.Name, u.Address, prefix, gateway,
                    Identify.MacAddress.FromBytes(nic.GetPhysicalAddress().GetAddressBytes()),
                    nic.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 || Directory.Exists($"/sys/class/net/{nic.Name}/wireless"),
                    SpeedOf(nic), index, OperatingSystem.IsWindows() && nic.Description is { Length: > 0 } m ? m : null);
                if (net.Contains(gateway)) found.Add(net);
            }
        }
        return [.. found.OrderByDescending(n => n.Address.Equals(preferred)).ThenBy(n => n.IsWifi)];
    }

    private static int PrefixOf(UnicastIPAddressInformation u)
    {
        try { if (u.PrefixLength is > 0 and <= 32) return u.PrefixLength; }
        catch (PlatformNotSupportedException) { }
        return 24;
    }

    private static long SpeedOf(NetworkInterface nic)
    {
        // Linux'ta sanal kartların bildirdiği hız gerçek bir hattı anlatmaz.
        if (OperatingSystem.IsLinux() && !Directory.Exists($"/sys/class/net/{nic.Name}/device")) return 0;
        try { return nic.Speed > 0 ? nic.Speed / 1_000_000 : 0; }
        catch (PlatformNotSupportedException) { return 0; }
    }

    /// <summary>İşletim sisteminin dışarı çıkarken seçeceği adres. Connect çağrısı UDP'de paket göndermez.</summary>
    private static IPAddress? PreferredSource()
    {
        try
        {
            using var s = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            s.Connect(IPAddress.Parse("192.0.2.1"), 9);
            return (s.LocalEndPoint as IPEndPoint)?.Address;
        }
        catch (SocketException) { return null; }
    }
}

public static class Ipv4
{
    public static uint ToUInt(IPAddress a)
    {
        Span<byte> b = stackalloc byte[4];
        a.MapToIPv4().TryWriteBytes(b, out _);
        return (uint)(b[0] << 24 | b[1] << 16 | b[2] << 8 | b[3]);
    }

    public static IPAddress FromUInt(uint v) => new([(byte)(v >> 24), (byte)(v >> 16), (byte)(v >> 8), (byte)v]);
    public static uint Mask(int prefix) => prefix <= 0 ? 0u : prefix >= 32 ? uint.MaxValue : uint.MaxValue << (32 - prefix);

    /// <summary>Yalnızca yerel ağ adresleri. Uygulama bunların dışına hiçbir ölçüm göndermez.</summary>
    public static bool IsPrivate(IPAddress a)
    {
        if (a.IsIPv4MappedToIPv6) a = a.MapToIPv4();
        if (a.AddressFamily != AddressFamily.InterNetwork) return false;
        var v = ToUInt(a);
        return (v & Mask(8)) == 0x0A000000 || (v & Mask(12)) == 0xAC100000 || (v & Mask(16)) == 0xC0A80000 || (v & Mask(16)) == 0xA9FE0000;
    }
}
