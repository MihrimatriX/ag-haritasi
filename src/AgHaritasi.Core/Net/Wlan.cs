using System.Diagnostics;
using System.Globalization;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Text;
using System.Text.RegularExpressions;
using AgHaritasi.Core.Identify;

namespace AgHaritasi.Core.Net;

/// <summary>Bu bilgisayarın ağ kartının bildirdikleri: kablo mu, hangi yayın, hangi hız.</summary>
public static partial class Adapter
{
    public static AdapterInfo Read(LocalNetwork net)
    {
        var info = new AdapterInfo
        {
            Name = net.AdapterName,
            Model = net.AdapterModel,
            Mac = net.Mac,
            Medium = net.IsWifi ? Medium.Wifi : Medium.Wired,
            LinkRateDown = net.SpeedMbps > 0 ? net.SpeedMbps : null,
            LinkRateUp = net.SpeedMbps > 0 ? net.SpeedMbps : null,
        };
        if (!net.IsWifi) return info;
        try { return OperatingSystem.IsWindows() ? Windows(info, net) : Linux(info, net); }
        catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException or IOException or System.ComponentModel.Win32Exception) { return info; }
    }

    public static string? BandOf(double mhz) => mhz switch { >= 2400 and < 2500 => "2.4", >= 4900 and < 5925 => "5", >= 5925 and < 7200 => "6", _ => null };

    /// <summary>Yayın okunamıyorsa hızdan anlaşılan bant. Wi-Fi 5 ve öncesi, 2,4 GHz'te iki antenle 400 Mbps'i geçemez; Wi-Fi 6'da bu kesin değildir.</summary>
    internal static string? BandFromRate(int? generation, double? mbps) => generation is 4 or 5 && mbps > 400 ? "5" : null;

    private static AdapterInfo Linux(AdapterInfo info, LocalNetwork net)
    {
        using var p = Process.Start(new ProcessStartInfo("iw", ["dev", net.AdapterName, "link"]) { RedirectStandardOutput = true, RedirectStandardError = true });
        if (p is null) return info;
        var text = p.StandardOutput.ReadToEnd();
        p.WaitForExit(2000);
        return ParseIw(info, text);
    }

    internal static AdapterInfo ParseIw(AdapterInfo info, string text)
    {
        string? M(Regex r) => r.Match(text) is { Success: true } m ? m.Groups[1].Value : null;
        double? D(Regex r) => double.TryParse(M(r), CultureInfo.InvariantCulture, out var v) ? v : null;
        return info with
        {
            Bssid = MacAddress.Normalize(M(IwBssid())),
            Ssid = M(IwSsid()),
            Band = D(IwFreq()) is { } f ? BandOf(f) : null,
            SignalDbm = (int?)D(IwSignal()),
            LinkRateDown = D(IwRx()) ?? info.LinkRateDown,
            LinkRateUp = D(IwTx()) ?? info.LinkRateUp,
        };
    }

    [GeneratedRegex(@"Connected to ([0-9a-f:]{17})")] private static partial Regex IwBssid();
    [GeneratedRegex(@"SSID: (.+)")] private static partial Regex IwSsid();
    [GeneratedRegex(@"freq: ([\d.]+)")] private static partial Regex IwFreq();
    [GeneratedRegex(@"signal: (-?\d+)")] private static partial Regex IwSignal();
    [GeneratedRegex(@"rx bitrate: ([\d.]+)")] private static partial Regex IwRx();
    [GeneratedRegex(@"tx bitrate: ([\d.]+)")] private static partial Regex IwTx();

    // ---- Windows: Native Wifi ----

    [SupportedOSPlatform("windows")]
    private static unsafe AdapterInfo Windows(AdapterInfo info, LocalNetwork net)
    {
        if (WlanOpenHandle(2, IntPtr.Zero, out _, out var h) != 0) return info;
        try
        {
            if (!Guid.TryParse(net.AdapterId, out var id)) return info;
            info = info with { WifiGeneration = GenerationOf(h, id) }; // konum izni istemez
            const int currentConnection = 7, channelNumber = 8, rssi = 0x10000102;
            const uint accessDenied = 5;
            var rc = WlanQueryInterface(h, in id, currentConnection, IntPtr.Zero, out var size, out var data, IntPtr.Zero);
            if (rc == accessDenied) return info with { LocationBlocked = true, Band = BandFromRate(info.WifiGeneration, info.LinkRateDown) };
            if (rc != 0) return info;
            try
            {
                // WLAN_CONNECTION_ATTRIBUTES: durum 4, mod 4, profil adı 512, sonra WLAN_ASSOCIATION_ATTRIBUTES (520. bayt).
                if (size < 520 + 68) return info;
                var a = (byte*)data + 520;
                var ssidLen = Math.Min(*(uint*)a, 32);
                var quality = *(uint*)(a + 56);
                info = info with
                {
                    Ssid = Encoding.UTF8.GetString(a + 4, (int)ssidLen),
                    Bssid = MacAddress.FromBytes(new ReadOnlySpan<byte>(a + 40, 6)),
                    LinkRateDown = *(uint*)(a + 60) / 1000.0,
                    LinkRateUp = *(uint*)(a + 64) / 1000.0,
                    SignalDbm = (int)(quality / 2) - 100,
                };
            }
            finally { WlanFreeMemory(data); }
            if (WlanQueryInterface(h, in id, channelNumber, IntPtr.Zero, out size, out data, IntPtr.Zero) == 0)
            {
                var ch = *(int*)data;
                WlanFreeMemory(data);
                // 6 GHz kanalları da 1'den başlar; aşağıdaki BSS listesi frekansı verirse onunla düzeltilir.
                info = info with { Channel = ch, Band = ch is >= 1 and <= 14 ? "2.4" : "5" };
            }
            if (WlanQueryInterface(h, in id, rssi, IntPtr.Zero, out size, out data, IntPtr.Zero) == 0)
            {
                info = info with { SignalDbm = *(int*)data };
                WlanFreeMemory(data);
            }
            if (FrequencyOf(h, id, info.Bssid) is { } khz) info = info with { Band = BandOf(khz / 1000.0) ?? info.Band };
            return info;
        }
        finally { WlanCloseHandle(h, IntPtr.Zero); }
    }

    [SupportedOSPlatform("windows")]
    private static unsafe int? GenerationOf(IntPtr h, Guid id)
    {
        if (WlanGetInterfaceCapability(h, in id, IntPtr.Zero, out var data) != 0) return null;
        try
        {
            // WLAN_INTERFACE_CAPABILITY: beş DWORD, sonuncusu tür sayısı; ardından DOT11_PHY_TYPE[64].
            var p = (uint*)data;
            return Generation(new ReadOnlySpan<uint>(p + 5, (int)Math.Min(p[4], 64)));
        }
        finally { WlanFreeMemory(data); }
    }

    /// <summary>DOT11_PHY_TYPE değerlerinden en yeni Wi-Fi nesli.</summary>
    internal static int? Generation(ReadOnlySpan<uint> phys)
    {
        int? best = null;
        foreach (var p in phys)
        {
            int? g = p switch { 7 => 4, 8 => 5, 10 => 6, 11 => 7, _ => null };
            if (g > (best ?? 0)) best = g;
        }
        return best;
    }

    [SupportedOSPlatform("windows")]
    private static unsafe uint? FrequencyOf(IntPtr h, Guid id, string? bssid)
    {
        if (bssid is null || WlanGetNetworkBssList(h, in id, IntPtr.Zero, 3 /* dot11_BSS_type_any */, 0, IntPtr.Zero, out var list) != 0) return null;
        try
        {
            // WLAN_BSS_LIST: toplam boy 4, sayı 4, WLAN_BSS_ENTRY[] (her biri 360 bayt; BSSID 40. baytta, merkez frekans 92. baytta, kHz).
            var n = *(uint*)(list + 4);
            for (var i = 0u; i < n; i++)
            {
                var e = (byte*)list + 8 + i * 360;
                if (MacAddress.FromBytes(new ReadOnlySpan<byte>(e + 40, 6)) == bssid) return *(uint*)(e + 92);
            }
            return null;
        }
        finally { WlanFreeMemory(list); }
    }

    [DllImport("wlanapi.dll")] private static extern uint WlanOpenHandle(uint version, IntPtr reserved, out uint negotiated, out IntPtr handle);
    [DllImport("wlanapi.dll")] private static extern uint WlanCloseHandle(IntPtr handle, IntPtr reserved);
    [DllImport("wlanapi.dll")] private static extern uint WlanQueryInterface(IntPtr handle, in Guid id, int op, IntPtr reserved, out uint size, out IntPtr data, IntPtr type);
    [DllImport("wlanapi.dll")] private static extern uint WlanGetNetworkBssList(IntPtr handle, in Guid id, IntPtr ssid, int bssType, int secure, IntPtr reserved, out IntPtr list);
    [DllImport("wlanapi.dll")] private static extern uint WlanGetInterfaceCapability(IntPtr handle, in Guid id, IntPtr reserved, out IntPtr capability);
    [DllImport("wlanapi.dll")] private static extern void WlanFreeMemory(IntPtr p);
}
