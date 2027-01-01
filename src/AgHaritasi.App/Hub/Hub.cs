using System.Collections.Concurrent;
using System.Net;
using AgHaritasi.App.Peers;
using AgHaritasi.App.Platform;
using AgHaritasi.Core;
using AgHaritasi.Core.Identify;
using AgHaritasi.Core.Measure;
using AgHaritasi.Core.Net;
using AgHaritasi.Core.Readers;
using AgHaritasi.Core.Topology;

namespace AgHaritasi.App.Hub;

/// <summary>Uygulamanın durumu: ağ, cihazlar, bağlantılar, katılanlar. Arayüz buradan çıkan tek görüntüyü çizer.</summary>
public sealed partial class HubCore : IAsyncDisposable
{
    public static readonly string Version = typeof(HubCore).Assembly.GetName().Version!.ToString(3);
    private static readonly TimeSpan RescanEvery = TimeSpan.FromMinutes(10);

    private readonly Lock _lock = new();
    private readonly CancellationTokenSource _stop = new();
    private readonly SpeedServer _tcp = new();
    private readonly SemaphoreSlim _scanGate = new(1, 1);
    private readonly ConcurrentDictionary<Guid, Func<UiMessage, Task>> _windows = new();
    private readonly SemaphoreSlim _dirty = new(0, 1);

    private LocalNetwork? _net;
    private IReadOnlyList<LocalNetwork> _nets = [];
    private NetworkFile _file = new();
    private string? _fileName;
    private Settings _settings;
    private List<Device> _devices = [];
    private IReadOnlyDictionary<string, Hints> _hints = new Dictionary<string, Hints>();
    private AdapterInfo _adapter = new();
    private ScanView? _scan;
    private DateTimeOffset? _scannedAt;
    private string? _problem;
    private readonly List<Peer> _peers = [];
    private bool _readerBusy, _firewall;
    private int _httpPort;

    public OrderRunner Runner { get; }

    public HubCore()
    {
        _settings = Store.Read("ayarlar.json", Json.Default.Settings) ?? new Settings();
        Runner = new OrderRunner(_tcp, () => _net);
    }

    public void Start(int httpPort)
    {
        _httpPort = httpPort;
        _ = Task.Run(BroadcastLoopAsync);
        _ = Task.Run(TestLoopAsync);
        _ = Task.Run(MainLoopAsync);
        _ = Task.Run(() => { _firewall = Shell.FirewallOpened(); Changed(); });
    }

    private async Task MainLoopAsync()
    {
        try
        {
            await ScanAsync(first: true);
            while (true)
            {
                await Task.Delay(TimeSpan.FromSeconds(15), _stop.Token);
                if (_testing || _windows.IsEmpty) continue;
                // Bilgisayar başka ağa geçtiyse beklemeden yeniden bak.
                var moved = LocalNetwork.FindAll() is var now && !now.Any(n => _net is not null && n.Address.Equals(_net.Address) && n.Gateway.Equals(_net.Gateway)) && (now.Count > 0 || _net is not null);
                if (moved || _scannedAt is null || DateTimeOffset.Now - _scannedAt > RescanEvery) await ScanAsync(first: moved);
                else if (_nextRepeat is { } at && DateTimeOffset.Now >= at) { PlanAll(); }
            }
        }
        catch (OperationCanceledException) { }
    }

    // ---- Tarama ----

    public async Task ScanAsync(bool first)
    {
        if (!await _scanGate.WaitAsync(0)) return;
        try
        {
            _nets = LocalNetwork.FindAll();
            var net = _nets.FirstOrDefault(n => n.AdapterId == _settings.NetworkId) ?? _nets.FirstOrDefault();
            if (net is null)
            {
                lock (_lock) { _net = null; _devices = []; _problem = "Bu bilgisayar bir ev ağına bağlı görünmüyor. Kabloyu ya da Wi-Fi bağlantısını kontrol et."; }
                Changed();
                return;
            }
            var changedNet = _net is null || !_net.Address.Equals(net.Address) || !_net.Gateway.Equals(net.Gateway);
            lock (_lock)
            {
                _net = net;
                _problem = null;
                if (changedNet) { _devices = []; _fileName = null; _file = new(); ClearPlan(); }
            }
            var result = await Scanner.RunAsync(net, p => { _scan = new(p.Phase, p.Step, p.Steps); Changed(); }, found =>
            {
                lock (_lock) { UseFile(found); if (_devices.Count == 0 || first) _devices = [.. found.Select(Dress)]; }
                Changed();
            }, _stop.Token);
            lock (_lock)
            {
                UseFile(result.Devices);
                _adapter = result.Adapter;
                _hints = result.Hints;
                Merge(result.Devices);
                _scannedAt = DateTimeOffset.Now;
                EnsureSelfPeer();
                foreach (var p in _peers.OfType<RemotePeer>()) p.DeviceId = DeviceAt(p.Ip)?.Id ?? p.DeviceId;
            }
            Save();
            await AutoReadRouterAsync();
        }
        catch (OperationCanceledException) { }
        catch (Exception e)
        {
            // Beklenmeyen bir hata uygulamayı sessizce "aranıyor" yazısında bırakmasın.
            Store.Note("tarama", e);
            lock (_lock) { _scannedAt = DateTimeOffset.Now; if (_devices.Count == 0) _problem = $"Tarama tamamlanamadı: {e.Message}"; }
        }
        finally { _scan = null; _scanGate.Release(); Changed(); }
        if (_settings.Auto) PlanMissing();
    }

    /// <summary>Kayıt dosyası ağa göre seçilir: modemin MAC adresi değişmedikçe aynı evdir.</summary>
    private void UseFile(IReadOnlyList<Device> found)
    {
        if (_fileName is not null || found.FirstOrDefault(d => d.IsGateway) is not { Mac: { } mac }) return;
        _fileName = $"ag-{mac.Replace(":", "")}.json";
        _file = Store.Read(_fileName, Json.Default.NetworkFile) ?? new();
    }

    private void Merge(IReadOnlyList<Device> found)
    {
        var now = found.ToDictionary(d => d.Id);
        // Bir bilgisayar uygulamaya katılmışsa taramaya yanıt vermese de ağdadır.
        foreach (var p in _peers.OfType<RemotePeer>())
            if (!now.Values.Any(d => d.Ip == p.Ip.ToString()) && _devices.FirstOrDefault(d => d.Id == p.DeviceId) is { } kept) now[kept.Id] = kept with { Online = true, LastSeen = DateTimeOffset.Now };
        var old = _file.Known.Concat(_devices).Where(d => !d.IsSelf && !d.IsGateway && !now.ContainsKey(d.Id) && DateTimeOffset.Now - d.LastSeen < TimeSpan.FromDays(14))
            .GroupBy(d => d.Id).Select(g => g.MaxBy(d => d.LastSeen)! with { Online = false, Ping = null });
        _devices = [.. now.Values.OrderBy(d => Ipv4.ToUInt(IPAddress.Parse(d.Ip))).Select(Dress), .. old.Where(d => now.Values.All(n => n.Mac != d.Mac || n.Mac is null)).Select(Dress)];
        _file = _file with { Known = [.. _devices.Where(d => !d.IsSelf)] };
    }

    private Device Dress(Device d) => d with { CustomName = _file.Names.GetValueOrDefault(d.Id), CustomKind = _file.Kinds.TryGetValue(d.Id, out var k) ? k : null };

    private Device? DeviceAt(IPAddress ip) => _devices.FirstOrDefault(d => d.Online && d.Ip == ip.ToString());

    // ---- Katılanlar ----

    private void EnsureSelfPeer()
    {
        var self = _devices.FirstOrDefault(d => d.IsSelf);
        _peers.RemoveAll(p => p is LocalPeer);
        if (self is null || _net is null) return;
        _peers.Insert(0, new LocalPeer(Runner) { DeviceId = self.Id, Ip = _net.Address, Hello = new PeerHello { Kind = PeerKind.Self, HttpPort = _httpPort, TcpPort = _tcp.Port } });
    }

    public bool OnMyNetwork(IPAddress ip) => _net?.Contains(ip) == true && Ipv4.IsPrivate(ip);

    /// <summary>Katılan cihazı haritadaki cihazla eşler; taramada görünmemişse şimdi ekler.</summary>
    public async Task<(string DeviceId, string Name)?> JoinAsync(RemotePeer peer)
    {
        var net = _net;
        if (net is null || peer.Ip.Equals(net.Address)) return null;
        Device? device;
        lock (_lock) device = DeviceAt(peer.Ip);
        if (device is null)
        {
            var mac = await Task.Run(() => Neighbors.Resolve(net, peer.Ip) ?? Neighbors.Read(net).FirstOrDefault(n => n.Ip.Equals(peer.Ip))?.Mac);
            var ping = await PingLoad.IdleAsync(peer.Ip, 8, _stop.Token);
            var random = mac is not null && MacAddress.IsRandom(mac);
            device = new Device { Id = mac ?? "ip:" + peer.Ip, Ip = peer.Ip.ToString(), Mac = mac, RandomMac = random, Vendor = Vendors.Lookup(mac), Ping = ping, LastSeen = DateTimeOffset.Now };
            lock (_lock) if (_devices.Any(d => d.Id == device.Id && d.Online && d.Ip != device.Ip)) device = device with { Id = $"{mac}/{peer.Ip}" };
        }
        // Cihazın kendi söylediği, tahminden iyidir.
        var (kind, told) = UserAgents.Read(peer.Hello);
        device = device with
        {
            Online = true, LastSeen = DateTimeOffset.Now, Name = device.Name ?? peer.Hello.Name ?? told, NameSource = device.Name is null ? "katılırken bildirdi" : device.NameSource,
            Kind = kind != DeviceKind.Unknown ? kind : device.Kind, KindReason = kind != DeviceKind.Unknown ? "Katıldığı sayfa ya da program bildirdi" : device.KindReason,
        };
        lock (_lock)
        {
            _devices = [.. _devices.Where(d => d.Id != device.Id), Dress(device)];
            peer.DeviceId = device.Id;
            _peers.RemoveAll(p => p is RemotePeer && p.DeviceId == device.Id && p.Hello.Kind == PeerKind.Browser && peer.Program);
            _peers.Add(peer);
            foreach (var p in _measured.Keys.Where(p => p.A == device.Id || p.B == device.Id).ToList()) _measured.Remove(p); // yeniden katılınca yeniden ölçülür
            _file = _file with { Known = [.. _devices.Where(d => !d.IsSelf)] };
        }
        Save();
        Changed();
        if (_settings.Auto && _scan is null) PlanMissing();
        return (device.Id, device.CustomName ?? device.Name ?? device.Ip);
    }

    public void Leave(RemotePeer peer)
    {
        peer.Lost();
        lock (_lock) _peers.Remove(peer);
        Changed();
    }

    // ---- Modem ----

    private RouterLogin? _login;

    private async Task AutoReadRouterAsync()
    {
        Device? gateway;
        IRouterReader? reader;
        RouterLogin? login;
        lock (_lock)
        {
            gateway = _devices.FirstOrDefault(d => d.IsGateway);
            if (gateway is null || RouterReaders.For(gateway, _hints.GetValueOrDefault(gateway.Id)) is not { } r) return;
            reader = r;
            var ip = IPAddress.Parse(gateway.Ip);
            login = reader.Need == LoginNeed.None ? new RouterLogin(ip, "", "") : _login is not null && _login.Host.Equals(ip) ? _login
                : _file.RouterUser is { } u && Store.Unprotect(_file.RouterSecret) is { } p ? new RouterLogin(ip, u, p) : null;
        }
        if (login is not null) await ReadRouterAsync(reader, login);
    }

    private async Task<UiReply> ReadRouterAsync(IRouterReader reader, RouterLogin login)
    {
        lock (_lock)
        {
            if (_readerBusy) return new("modemOku", false, "Modem zaten okunuyor.");
            _readerBusy = true;
        }
        Changed();
        try
        {
            var table = await reader.ReadAsync(login, _stop.Token);
            UseTable(table);
            lock (_lock) _login = login;
            var n = Matched(table);
            return new("modemOku", true, n == 0 ? "Modem okundu ama listedeki cihazlar taramadakilerle eşleşmedi." : $"{n} cihazın bağlantısı modemden okundu.");
        }
        catch (RouterReadException e) { return new("modemOku", false, e.Message); }
        catch (OperationCanceledException) { return new("modemOku", false, "Durduruldu."); }
        finally
        {
            lock (_lock) _readerBusy = false;
            Changed();
        }
    }

    private void UseTable(RouterTable table)
    {
        lock (_lock) _file = _file with { Tables = [table], TableAt = DateTimeOffset.Now };
        Save();
        Changed();
    }

    private int Matched(RouterTable t)
    {
        lock (_lock) return MatchedLocked(t, _devices);
    }

    internal static int MatchedLocked(RouterTable t, IReadOnlyList<Device> devices)
    {
        var online = devices.Where(d => d.Online && !d.IsGateway).ToList();
        var ids = new HashSet<string>();
        foreach (var r in t.Rows)
        {
            if (r.Medium == Medium.Unknown && r.ParentMac is null) continue;
            if (TopologyBuilder.MatchRow(r, online) is { } dev) ids.Add(dev.Id);
        }
        return ids.Count;
    }

    // ---- Arayüzden gelen işler ----

    public async Task<UiReply?> RunAsync(UiCommand c)
    {
        switch (c.Do)
        {
            case "tara": _ = Task.Run(() => ScanAsync(first: false)); return null;
            case "hepsiniOlc": PlanAll(); return null;
            case "olc" when c.Id is not null && c.To is not null: return PlanOne(c.Id, c.To);
            case "durdur": StopTests(); return null;
            case "ad" when c.Id is not null:
                Edit(f => { if (string.IsNullOrWhiteSpace(c.Text)) f.Names.Remove(c.Id); else f.Names[c.Id] = c.Text.Trim()[..Math.Min(60, c.Text.Trim().Length)]; });
                return null;
            case "tur" when c.Id is not null:
                Edit(f => { if (c.Kind is { } k) f.Kinds[c.Id] = k; else f.Kinds.Remove(c.Id); });
                return null;
            case "bagla" when c.Id is not null:
                Edit(f => { if (c.To is null && c.Medium is null) f.Links.Remove(c.Id); else f.Links[c.Id] = new ManualLink(c.To, c.Medium ?? Medium.Unknown, c.Band); });
                return null;
            case "unut" when c.Id is not null:
                lock (_lock)
                {
                    if (_devices.FirstOrDefault(d => d.Id == c.Id) is { Online: false }) _devices = [.. _devices.Where(d => d.Id != c.Id)];
                    _file = _file with { Known = [.. _devices.Where(d => !d.IsSelf)] };
                }
                Save(); Changed();
                return null;
            case "yapistir":
            {
                var table = PastedTable.Parse((c.Text ?? "")[..Math.Min(400_000, (c.Text ?? "").Length)], $"Yapıştırdığın modem listesi ({DateTime.Now:dd.MM HH:mm})");
                var n = Matched(table);
                if (n == 0) return new(c.Do, false, table.Rows.Count == 0 ? "Metinde cihaz adresi bulunamadı. Bağlı cihazlar sayfasının tamamını seçip kopyaladığından emin ol."
                    : $"{table.Rows.Count} cihaz bulundu ama hiçbirinin yanında kablo ya da Wi-Fi bilgisi okunamadı.");
                UseTable(table);
                return new(c.Do, true, $"{n} cihazın bağlantısı listeden okundu.");
            }
            case "tabloyuSil":
                lock (_lock) _file = _file with { Tables = [], TableAt = null };
                Save(); Changed();
                return null;
            case "modemOku":
            {
                Device? gateway;
                lock (_lock) gateway = _devices.FirstOrDefault(d => d.IsGateway);
                if (gateway is null || RouterReaders.Find(c.Id ?? "") is not { } reader) return new(c.Do, false, "Modem bulunamadı.");
                var login = new RouterLogin(IPAddress.Parse(gateway.Ip), c.User?.Trim() ?? "", c.Password ?? "");
                var reply = await ReadRouterAsync(reader, login);
                if (reply.Ok && reader.Need != LoginNeed.None)
                {
                    lock (_lock) _file = c.Remember ? _file with { RouterUser = login.User, RouterSecret = Store.Protect(login.Password) } : _file with { RouterUser = null, RouterSecret = null };
                    Save(); Changed();
                }
                return reply;
            }
            case "modemiUnut":
                lock (_lock) { _file = _file with { RouterUser = null, RouterSecret = null }; _login = null; }
                Save(); Changed();
                return null;
            case "ayar" when c.Settings is { } s:
                var moved = s.NetworkId != _settings.NetworkId;
                _settings = s with { RepeatMinutes = Math.Clamp(s.RepeatMinutes, 0, 1440) };
                Store.Write("ayarlar.json", _settings, Json.Default.Settings);
                ScheduleRepeat();
                Changed();
                if (moved) { StopTests(); _ = Task.Run(() => ScanAsync(first: true)); }
                return null;
            case "guvenlikDuvari":
                _firewall = await Shell.OpenFirewallAsync();
                Changed();
                return new(c.Do, _firewall, _firewall ? "İzin verildi. Öteki cihazlar şimdi katılabilir." : "İzin verilmedi. Windows'un sorduğu yönetici onayı gerekiyor.");
            case "konumAyari": Shell.OpenLocationSettings(); return null;
            default: return null;
        }
    }

    private void Edit(Action<NetworkFile> change)
    {
        lock (_lock) { change(_file); _devices = [.. _devices.Select(Dress)]; }
        Save();
        Changed();
    }

    private void Save()
    {
        lock (_lock) if (_fileName is not null) Store.Write(_fileName, _file, Json.Default.NetworkFile);
    }

    // ---- Arayüze yayın ----

    public IDisposable Watch(Func<UiMessage, Task> send)
    {
        var id = Guid.NewGuid();
        _windows[id] = send;
        Changed();
        return new Off(() => _windows.TryRemove(id, out _));
    }

    public int Windows => _windows.Count;
    public int Peers { get { lock (_lock) return _peers.Count; } }
    private sealed class Off(Action a) : IDisposable { public void Dispose() => a(); }

    private void Changed() { try { _dirty.Release(); } catch (SemaphoreFullException) { } }

    private async Task BroadcastLoopAsync()
    {
        try
        {
            while (true)
            {
                await _dirty.WaitAsync(_stop.Token);
                await SendAllAsync(new UiMessage { State = View() });
                await Task.Delay(120, _stop.Token);
            }
        }
        catch (OperationCanceledException) { }
    }

    private Task SendAllAsync(UiMessage m) => Task.WhenAll(_windows.Values.Select(w => w(m)));

    /// <summary>Kim nereye bağlı. Kilit altında çağrılır.</summary>
    private TopologyResult Links(IReadOnlyList<Device> online)
    {
        var agents = _peers.OfType<RemotePeer>().Where(p => p.Hello.Adapter is not null).GroupBy(p => p.DeviceId).ToDictionary(g => g.Key, g => g.Last().Hello.Adapter!);
        return TopologyBuilder.Build(new TopologyInput { Devices = online, SelfAdapter = _adapter, AgentAdapters = agents, Tables = _file.Tables, Manual = _file.Links });
    }

    public Snapshot View()
    {
        lock (_lock)
        {
            var online = _devices.Where(d => d.Online).ToList();
            var topology = Links(online);
            var latest = Latest(online);
            var gateway = online.FirstOrDefault(d => d.IsGateway);
            var reader = gateway is null ? null : RouterReaders.For(gateway, _hints.GetValueOrDefault(gateway.Id));
            return new Snapshot
            {
                Version = Version, Problem = _problem, NetworkId = _net?.AdapterId, Cidr = _net?.Cidr, Adapter = _net is null ? null : _adapter,
                Networks = [.. _nets.Select(n => new NetworkChoice(n.AdapterId, n.AdapterName, n.Cidr, n.IsWifi))],
                Scan = _scan, ScannedAt = _scannedAt, Devices = _devices, Links = topology.Links, Extras = topology.Extras,
                Speeds = ProvenSpeed.Compute(topology.Links, latest), Measurements = [.. latest.Select(m => Echo.OneWay(topology.Links, m))],
                Peers = [.. _peers.Select(p => new PeerView(p.DeviceId, p.Hello.Kind, p.Hello.Name ?? "", p.Hello.Rtc))],
                Test = _current, TestsLeft = _plan.Count + (_current is not null ? 1 : 0), TestsDone = _done, NextRepeat = _nextRepeat, Settings = _settings,
                Router = new RouterView
                {
                    ReaderId = reader?.Id, ReaderName = reader?.Name, Need = reader?.Need ?? LoginNeed.None, Hint = reader?.Hint, Remembered = _file.RouterSecret is not null,
                    User = _file.RouterUser, CanRemember = Store.CanProtect, Busy = _readerBusy, Source = _file.Tables.LastOrDefault()?.Source, ReadAt = _file.TableAt,
                    Matched = _file.Tables.Sum(t => MatchedLocked(t, _devices)), Address = gateway?.Ip,
                },
                JoinUrl = _net is null ? null : $"http://{_net.Address}:{_httpPort}", HasAgentDownload = AgentFile is not null, IsWindows = OperatingSystem.IsWindows(), FirewallOpened = _firewall,
            };
        }
    }

    /// <summary>Öteki bilgisayarlara verilecek program: bu dosyanın kendisi.</summary>
    public static string? AgentFile { get; } =
        Environment.GetEnvironmentVariable("AGHARITASI_INDIR") is { Length: > 0 } f && File.Exists(f) ? f
        : OperatingSystem.IsWindows() && Environment.ProcessPath is { } p && !p.EndsWith("dotnet.exe", StringComparison.OrdinalIgnoreCase) ? p : null;

    public string? LanAddress => _net?.Address.ToString();

    public async ValueTask DisposeAsync()
    {
        StopTests();
        await _stop.CancelAsync();
        await _tcp.DisposeAsync();
    }
}
