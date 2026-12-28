using AgHaritasi.App.Agent;
using AgHaritasi.App.Hub;
using AgHaritasi.App.Platform;

// Dosya adı "AgHaritasi-katil-<adres>-<port>.exe" ise ya da --katil verilmişse öteki bilgisayarın katılan programıdır.
var headless = args.Contains("--penceresiz");
var at = Array.IndexOf(args, "--katil");
var hub = at >= 0 && at + 1 < args.Length ? AgentProgram.HubFrom(args[at + 1]) : AgentProgram.HubFromFileName(Environment.ProcessPath);
if (at >= 0 && hub is null) { Console.Error.WriteLine("--katil için ev ağındaki bir adres gerekli, örnek: --katil http://192.168.1.20:8790"); return 2; }
try { return hub is not null ? await AgentProgram.RunAsync(hub, !headless) : await HubServer.RunAsync(!headless); }
catch (Exception e)
{
    // Konsolu olmayan bir program; hata görünmeden kapanmasın.
    Store.Note("açılış", e);
    if (headless) Console.Error.WriteLine(e);
    else Shell.Alert($"Program bir hata yüzünden kapandı.\n\n{e.Message}\n\nAyrıntı: {Path.Combine(Store.Folder, "hatalar.txt")}");
    return 1;
}
