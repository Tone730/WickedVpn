using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Wicked.Core.Engine;

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddWindowsService(options => options.ServiceName = "Wicked Core");
builder.Services.AddSingleton<IVpnEngine, UnconfiguredVpnEngine>();
builder.Services.AddHostedService<WickedCoreWorker>();
await builder.Build().RunAsync();

internal sealed class WickedCoreWorker(ILogger<WickedCoreWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        logger.LogInformation("Wicked Core service scaffold started. No VPN engine is configured.");
        while (!stoppingToken.IsCancellationRequested)
        {
            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
        }
    }
}
