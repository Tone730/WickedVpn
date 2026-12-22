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
    // Keep the interactive secret in a bounded mutable buffer. Avoid creating
    // an immutable managed string that cannot be reliably cleared afterward.
    var characters = new char[16 * 1024];
    var count = 0;
    try
    {
        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter) break;
            if (key.Key == ConsoleKey.Backspace)
            {
                if (count > 0) characters[--count] = '\0';
                continue;
            }
            if (!char.IsControl(key.KeyChar))
            {
                if (count == characters.Length)
                    throw new InvalidOperationException("The VPN access key exceeds the maximum supported input length.");
                characters[count++] = key.KeyChar;
            }
        }
        Console.WriteLine();
        DpapiAccessKeyProvider.Provision(characters.AsSpan(0, count));
        Console.WriteLine("VpnHood credential stored using Windows DPAPI.");
    }
    finally
    {
        Array.Clear(characters);
    }
    return;
}

if (args.Length != 0)
    throw new ArgumentException("Unsupported command-line option.");

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddWindowsService(options => options.ServiceName = "Wicked Core");
builder.Services.AddSingleton<IAccessKeyProvider, DpapiAccessKeyProvider>();
// WFP kill switch + WireGuard adapter exist but are gated off and unproven
// on Windows (EngineFeatureFlags.KillSwitchEnforcementAvailable stays
// false). The registered IVpnEngine remains VpnHood; switching the default
// engine to WireGuardTunnelEngine is a deliberate future change made only
// with Windows kill-switch/tunnel test evidence.
builder.Services.AddSingleton<IKillSwitch, WfpKillSwitch>();
builder.Services.AddSingleton<WireGuardTunnelEngine>();
builder.Services.AddSingleton<ExternalLayers>();
builder.Services.AddSingleton<IVpnEngine, VpnHoodEngine>();
builder.Services.AddHostedService<WickedPipeServer>();
await builder.Build().RunAsync();
