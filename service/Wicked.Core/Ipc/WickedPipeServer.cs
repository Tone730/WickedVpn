using System.Buffers.Binary;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Wicked.Core.Contracts;
using Wicked.Core.Engine;

namespace Wicked.Core.Ipc;

/// <summary>
/// Local named-pipe control endpoint. The installer must provision
/// WICKED_ALLOWED_CLIENT_SID with the interactive user's SID.
/// No pipe is created with a permissive default ACL.
/// </summary>
public sealed class WickedPipeServer(
    IVpnEngine engine,
    ILogger<WickedPipeServer> logger) : BackgroundService
{
    public const string PipeName = "WickedVpn.Control.v1";
    private const int MaxMessageBytes = 16 * 1024;
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(30);
    private static readonly JsonSerializerOptions JsonOptions = CreateJsonOptions();

    private static JsonSerializerOptions CreateJsonOptions()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
        return options;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var allowedSidText = Environment.GetEnvironmentVariable("WICKED_ALLOWED_CLIENT_SID");
        if (string.IsNullOrWhiteSpace(allowedSidText))
        {
            logger.LogCritical("WICKED_ALLOWED_CLIENT_SID is missing. IPC endpoint will not start.");
            throw new InvalidOperationException("The installer must configure WICKED_ALLOWED_CLIENT_SID before starting Wicked Core.");
        }

        SecurityIdentifier allowedSid;
        try
        {
            allowedSid = new SecurityIdentifier(allowedSidText);
        }
        catch (ArgumentException)
        {
            logger.LogCritical("WICKED_ALLOWED_CLIENT_SID is invalid. IPC endpoint will not start.");
            throw new InvalidOperationException("WICKED_ALLOWED_CLIENT_SID must contain a valid Windows SID.");
        }

        var security = new PipeSecurity();
        security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        security.AddAccessRule(new PipeAccessRule(
            allowedSid,
            PipeAccessRights.ReadWrite,
            AccessControlType.Allow));
        security.AddAccessRule(new PipeAccessRule(
            new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null),
            PipeAccessRights.FullControl,
            AccessControlType.Allow));

        logger.LogInformation("Wicked VPN control pipe is starting with an explicit client SID ACL.");

        while (!stoppingToken.IsCancellationRequested)
        {
            await using var pipe = NamedPipeServerStreamAcl.Create(
                PipeName,
                PipeDirection.InOut,
                maxNumberOfServerInstances: 1,
                PipeTransmissionMode.Byte,
                PipeOptions.Asynchronous,
                inBufferSize: 4096,
                outBufferSize: 4096,
                security);

            await pipe.WaitForConnectionAsync(stoppingToken);
            using var requestCts = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            requestCts.CancelAfter(RequestTimeout);
            try
            {
                await HandleClientAsync(pipe, requestCts.Token);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (OperationCanceledException)
            {
                logger.LogWarning("Wicked VPN IPC request exceeded its time limit.");
            }
            catch (Exception ex)
            {
                logger.LogWarning("Wicked VPN IPC request failed: {ExceptionType}", ex.GetType().Name);
            }
        }
    }

    private async Task HandleClientAsync(NamedPipeServerStream pipe, CancellationToken cancellationToken)
    {
        var header = new byte[sizeof(int)];
        await pipe.ReadExactlyAsync(header, cancellationToken);
        var length = BinaryPrimitives.ReadInt32LittleEndian(header);
        if (length is <= 0 or > MaxMessageBytes)
            throw new InvalidDataException("IPC message size is invalid.");

        var payload = new byte[length];
        await pipe.ReadExactlyAsync(payload, cancellationToken);
        var request = JsonSerializer.Deserialize<IpcRequest>(payload, JsonOptions)
            ?? throw new InvalidDataException("IPC request is empty.");

        IpcResponse response;
        switch (request.Command)
        {
            case "status":
                response = new IpcResponse(true, "status", engine.Status);
                break;

            case "connect":
                if (string.IsNullOrWhiteSpace(request.ProfileId) ||
                    string.IsNullOrWhiteSpace(request.AccessKeyReference))
                {
                    response = new IpcResponse(false, "connect", engine.Status, "INVALID_REQUEST");
                    break;
                }

                try
                {
                    await engine.ConnectAsync(
                        new ConnectRequest(request.ProfileId, request.AccessKeyReference),
                        cancellationToken);
                    response = new IpcResponse(true, "connect", engine.Status);
                }
                catch (ArgumentException)
                {
                    response = new IpcResponse(false, "connect", engine.Status, "INVALID_CONNECT_REQUEST");
                }
                catch (InvalidOperationException)
                {
                    response = new IpcResponse(false, "connect", engine.Status, "ENGINE_NOT_READY");
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception)
                {
                    response = new IpcResponse(false, "connect", engine.Status, "VPN_ENGINE_CONNECT_FAILED");
                }
                break;

            case "disconnect":
                try
                {
                    await engine.DisconnectAsync(cancellationToken);
                    response = new IpcResponse(true, "disconnect", engine.Status);
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception)
                {
                    response = new IpcResponse(false, "disconnect", engine.Status, "VPN_ENGINE_DISCONNECT_FAILED");
                }
                break;

            default:
                response = new IpcResponse(false, request.Command, engine.Status, "UNKNOWN_COMMAND");
                break;
        }

        var bytes = JsonSerializer.SerializeToUtf8Bytes(response, JsonOptions);
        var responseHeader = new byte[sizeof(int)];
        BinaryPrimitives.WriteInt32LittleEndian(responseHeader, bytes.Length);
        await pipe.WriteAsync(responseHeader, cancellationToken);
        await pipe.WriteAsync(bytes, cancellationToken);
        await pipe.FlushAsync(cancellationToken);
    }
}
