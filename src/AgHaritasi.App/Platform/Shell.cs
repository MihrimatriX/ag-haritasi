using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace AgHaritasi.App.Platform;

/// <summary>Windows'a dokunan her şey burada: pencere, güvenlik duvarı, ayar sayfası.</summary>
public static partial class Shell
{
    private const string Rule = "Ag Haritasi";

    /// <summary>Arayüzü adres çubuğu olmayan kendi penceresinde açar. Edge yoksa varsayılan tarayıcıda.</summary>
    public static void OpenWindow(string url)
    {
        if (Environment.GetEnvironmentVariable("AGHARITASI_PENCERESIZ") == "1") return;
        if (OperatingSystem.IsWindows())
        {
            foreach (var root in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.LocalApplicationData })
                foreach (var exe in new[] { @"Microsoft\Edge\Application\msedge.exe", @"Google\Chrome\Application\chrome.exe" })
                {
                    var path = Path.Combine(Environment.GetFolderPath(root), exe);
                    if (File.Exists(path) && Start(new ProcessStartInfo(path) { ArgumentList = { "--app=" + url, "--window-size=1360,880" } })) return;
                }
        }
        OpenUrl(url);
    }

    public static bool OpenUrl(string url) => Start(new ProcessStartInfo(url) { UseShellExecute = true });

    public static bool OpenLocationSettings() => OperatingSystem.IsWindows() && Start(new ProcessStartInfo("ms-settings:privacy-location") { UseShellExecute = true });

    private static bool Start(ProcessStartInfo info)
    {
        try { using var p = Process.Start(info); return true; }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException or FileNotFoundException or PlatformNotSupportedException) { return false; }
    }

    public static bool FirewallOpened()
    {
        if (!OperatingSystem.IsWindows()) return true;
        try
        {
            using var p = Process.Start(new ProcessStartInfo("netsh", ["advfirewall", "firewall", "show", "rule", "name=" + Rule]) { RedirectStandardOutput = true, CreateNoWindow = true });
            if (p is null) return false;
            var text = p.StandardOutput.ReadToEnd();
            return p.WaitForExit(4000) && p.ExitCode == 0 && text.Contains(Rule, StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException) { return false; }
    }

    /// <summary>
    /// Yalnızca yerel ağdan ve yalnızca bu programa izin verir. Windows'un ilk sorusunda "İptal" denmişse engelleme kuralı kalır,
    /// o yüzden önce bu programa ait eski kurallar silinir. Yönetici onayını Windows sorar.
    /// </summary>
    public static async Task<bool> OpenFirewallAsync()
    {
        if (!OperatingSystem.IsWindows() || Environment.ProcessPath is not { } exe || exe.Contains('"')) return false;
        var line = $"/d /s /c \"netsh advfirewall firewall delete rule name=all program=\"{exe}\" & netsh advfirewall firewall add rule name=\"{Rule}\" dir=in action=allow program=\"{exe}\" profile=any remoteip=localsubnet enable=yes\"";
        try
        {
            using var p = Process.Start(new ProcessStartInfo("cmd.exe", line) { UseShellExecute = true, Verb = "runas", WindowStyle = ProcessWindowStyle.Hidden });
            if (p is null) return false;
            await p.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(60));
            return FirewallOpened();
        }
        catch (Exception e) when (e is Win32Exception or TimeoutException or InvalidOperationException) { return false; } // kullanıcı onaylamadı
    }

    /// <summary>Arayüz açılamadan çıkan hatayı küçük bir Windows iletisiyle gösterir.</summary>
    public static void Alert(string text)
    {
        if (OperatingSystem.IsWindows()) _ = MessageBox(0, text, "Ağ Haritası", 0x10);
        else Console.Error.WriteLine(text);
    }

    [LibraryImport("user32.dll", EntryPoint = "MessageBoxW", StringMarshalling = StringMarshalling.Utf16)]
    private static partial int MessageBox(nint owner, string text, string caption, uint type);
}
