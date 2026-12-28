using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;

namespace AgHaritasi.App.Platform;

/// <summary>Kayıtlar bu bilgisayarda, kullanıcının kendi klasöründe durur. Hiçbir şey dışarı gönderilmez.</summary>
public static class Store
{
    public static string Folder { get; } = Prepare();

    private static string Prepare()
    {
        var dir = Environment.GetEnvironmentVariable("AGHARITASI_VERI") is { Length: > 0 } d ? d
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolderOption.Create), "AgHaritasi");
        try { Directory.CreateDirectory(dir); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            dir = Path.Combine(Path.GetTempPath(), "AgHaritasi"); // klasör açılamıyorsa geçici klasörle devam et
            Directory.CreateDirectory(dir);
        }
        return dir;
    }

    public static T? Read<T>(string name, JsonTypeInfo<T> type) where T : class
    {
        var path = Path.Combine(Folder, name);
        try { return File.Exists(path) ? JsonSerializer.Deserialize(File.ReadAllBytes(path), type) : null; }
        catch (Exception e) when (e is JsonException or IOException or UnauthorizedAccessException)
        {
            // Bozuk dosyanın üstüne yazıp kullanıcının adlarını kaybetme; kenara koy.
            try { File.Move(path, path + ".bozuk", true); } catch (Exception x) when (x is IOException or UnauthorizedAccessException) { }
            return null;
        }
    }

    public static void Write<T>(string name, T value, JsonTypeInfo<T> type)
    {
        var path = Path.Combine(Folder, name);
        try
        {
            File.WriteAllBytes(path + ".yeni", JsonSerializer.SerializeToUtf8Bytes(value, type));
            File.Move(path + ".yeni", path, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    private static readonly Lock Gate = new();

    /// <summary>Beklenmeyen hatayı aynı klasördeki hatalar.txt dosyasına yazar. Dosya bu bilgisayarda kalır; sorun bildirirken bakmak içindir.</summary>
    public static void Note(string where, Exception error)
    {
        var path = Path.Combine(Folder, "hatalar.txt");
        try
        {
            lock (Gate)
            {
                if (new FileInfo(path) is { Exists: true, Length: > 256 * 1024 }) File.Move(path, path + ".eski", true);
                File.AppendAllText(path, $"{DateTimeOffset.Now:yyyy-MM-dd HH:mm:ss} {where}: {error}\r\n\r\n");
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    public static bool CanProtect => OperatingSystem.IsWindows();

    /// <summary>Windows'un kendi korumasıyla (DPAPI) şifreler: yalnızca bu Windows kullanıcısı açabilir.</summary>
    public static string? Protect(string secret) =>
        OperatingSystem.IsWindows() ? Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(secret), "AgHaritasi"u8.ToArray(), DataProtectionScope.CurrentUser)) : null;

    public static string? Unprotect(string? secret)
    {
        if (secret is null || !OperatingSystem.IsWindows()) return null;
        try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(secret), "AgHaritasi"u8.ToArray(), DataProtectionScope.CurrentUser)); }
        catch (Exception e) when (e is CryptographicException or FormatException) { return null; }
    }
}
