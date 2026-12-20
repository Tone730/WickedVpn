using System.Security.Principal;
using Microsoft.Extensions.Hosting;
using Wicked.Core.Engine;
using Wicked.Core.Ipc;

if (args.Length == 1 && string.Equals(args[0], "--provision-access-key", StringComparison.Ordinal))
{
    if (!OperatingSystem.IsWindows())
        throw new PlatformNotSupportedException("Credential provisioning is supported only on Windows.");
    using var identity = WindowsIdentity.GetCurrent();
    var principal = new WindowsPrincipal(identity);
    if (!principal.IsInRole(WindowsBuiltInRole.Administrator))
        throw new UnauthorizedAccessException("Run credential provisioning from an elevated PowerShell session.");

    Console.Write("VpnHood access key (input hidden): ");
    var characters = new List<char>();
    while (true)
    {
        var key = Console.ReadKey(intercept: true);
        if (key.Key == ConsoleKey.Enter) break;
        if (key.Key == ConsoleKey.Backspace)
        {
            if (characters.Count > 0) characters.RemoveAt(characters.Count - 1);
            continue;
        }
        if (!char.IsControl(key.KeyChar)) characters.Add(key.KeyChar);
    }
    Console.WriteLine();
    var accessKey = new string(characters.ToArray());
    try
    {
        DpapiAccessKeyProvider.Provision(accessKey);
        Console.WriteLine("VpnHood credential stored using Windows DPAPI.");
    }
    finally
    {
        Array.Clear(characters.ToArray());
        accessKey = string.Empty;
    }
    return;
}

if (args.Length != 0)
    throw new ArgumentException("Unsupported command-line option.");

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddWindowsService(options => options.ServiceName = "Wicked Core");
builder.Services.AddSingleton<IAccessKeyProvider, DpapiAccessKeyProvider>();
builder.Services.AddSingleton<IVpnEngine, VpnHoodEngine>();
builder.Services.AddHostedService<WickedPipeServer>();
await builder.Build().RunAsync();
