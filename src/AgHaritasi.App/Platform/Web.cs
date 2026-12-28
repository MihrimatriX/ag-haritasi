using System.Net;
using System.Net.Sockets;
using System.Reflection;

namespace AgHaritasi.App.Platform;

/// <summary>Merkezin ve küçük programın ortak web parçaları.</summary>
public static class Web
{
    public static WebApplication Build(int port)
    {
        var b = WebApplication.CreateSlimBuilder(new WebApplicationOptions { Args = [], ContentRootPath = AppContext.BaseDirectory });
        b.Logging.ClearProviders();
        if (Environment.GetEnvironmentVariable("AGHARITASI_GUNLUK") == "1") b.Logging.AddSimpleConsole();
        b.WebHost.ConfigureKestrel(k =>
        {
            k.AddServerHeader = false;
            k.Limits.MaxRequestBodySize = 64 * 1024;
            k.Limits.MaxConcurrentUpgradedConnections = 256;
            k.Limits.MinResponseDataRate = null;
            k.Listen(IPAddress.Any, port);
        });
        // Katılmış telefon ve bilgisayarların açık bağlantısı kapanışı bekletmesin (varsayılan 30 sn).
        b.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromSeconds(2));
        var app = b.Build();
        app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20) });
        app.Use((ctx, next) =>
        {
            var h = ctx.Response.Headers;
            h.XContentTypeOptions = "nosniff";
            h.XFrameOptions = "DENY";
            h["Referrer-Policy"] = "no-referrer";
            h.ContentSecurityPolicy = "default-src 'self'; connect-src 'self' ws:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
            return next(ctx);
        });
        return app;
    }

    public static int FreePort(int from)
    {
        for (var p = from; p < from + 20; p++)
        {
            try { using var l = new TcpListener(IPAddress.Any, p) { ExclusiveAddressUse = true }; l.Start(); l.Stop(); return p; }
            catch (SocketException) { }
        }
        throw new IOException($"{from} ile {from + 19} arasındaki bağlantı noktalarının hepsi başka programlarca kullanılıyor.");
    }

    public static IPAddress Remote(HttpContext c) => c.Connection.RemoteIpAddress is { } a ? a.IsIPv4MappedToIPv6 ? a.MapToIPv4() : a : IPAddress.None;

    /// <summary>
    /// Arayüz yalnızca bu bilgisayardan ve gerçek adresiyle açılır. Host denetimi, bir internet sayfasının adını 127.0.0.1'e
    /// çevirip buraya ulaşmasını (DNS rebinding) keser.
    /// </summary>
    public static bool IsLocal(HttpContext c) => IPAddress.IsLoopback(Remote(c)) && (c.Request.Host.Host is "127.0.0.1" or "localhost");

    public static bool HostIsAddress(HttpContext c) => IPAddress.TryParse(c.Request.Host.Host, out var ip) && ip.Equals(c.Connection.LocalIpAddress is { IsIPv4MappedToIPv6: true } m ? m.MapToIPv4() : c.Connection.LocalIpAddress);

    /// <summary>Tarayıcı isteğiyse kaynak sayfanın adresi bizim adresimiz olmalı.</summary>
    public static bool SameOrigin(HttpContext c) => c.Request.Headers.Origin is not [{ Length: > 0 } o] || (Uri.TryCreate(o, UriKind.Absolute, out var u) && u.Authority == c.Request.Host.Value);

    private static readonly Dictionary<string, string> Files = Assembly.GetExecutingAssembly().GetManifestResourceNames()
        .Where(n => n.StartsWith("web/", StringComparison.Ordinal)).ToDictionary(n => n[3..].Replace('\\', '/'), n => n);

    public static async Task<bool> FileAsync(HttpContext c, string path)
    {
        if (!Files.TryGetValue(path, out var name)) return false;
        await using var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)!;
        c.Response.ContentType = Path.GetExtension(path) switch
        {
            ".html" => "text/html; charset=utf-8", ".js" => "text/javascript; charset=utf-8", ".css" => "text/css; charset=utf-8",
            ".svg" => "image/svg+xml", ".woff2" => "font/woff2", ".png" => "image/png", ".ico" => "image/x-icon", _ => "application/octet-stream",
        };
        c.Response.Headers.CacheControl = path.StartsWith("/assets/", StringComparison.Ordinal) ? "public, max-age=31536000, immutable" : "no-store";
        c.Response.ContentLength = s.Length;
        await s.CopyToAsync(c.Response.Body, c.RequestAborted);
        return true;
    }

    public static Task TextAsync(HttpContext c, int status, string text)
    {
        c.Response.StatusCode = status;
        c.Response.ContentType = "text/plain; charset=utf-8";
        return c.Response.WriteAsync(text);
    }
}
