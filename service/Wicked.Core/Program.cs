using Microsoft.Extensions.Hosting;
using Wicked.Core.Engine;
using Wicked.Core.Ipc;

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddWindowsService(options => options.ServiceName = "Wicked Core");
builder.Services.AddSingleton<IAccessKeyProvider, UnconfiguredAccessKeyProvider>();
builder.Services.AddSingleton<IVpnEngine, VpnHoodEngine>();
builder.Services.AddHostedService<WickedPipeServer>();
await builder.Build().RunAsync();
