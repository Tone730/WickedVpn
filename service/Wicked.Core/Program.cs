using Microsoft.Extensions.Hosting;
using Wicked.Core.Engine;
using Wicked.Core.Ipc;

if (args.Length > 0)
    throw new ArgumentException("Wicked Core does not accept command-line options.");

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddWindowsService(options => options.ServiceName = "Wicked Core");
builder.Services.AddSingleton<IAccessKeyProvider, DpapiAccessKeyProvider>();
builder.Services.AddSingleton<IVpnEngine, VpnHoodEngine>();
builder.Services.AddHostedService<WickedPipeServer>();
await builder.Build().RunAsync();
