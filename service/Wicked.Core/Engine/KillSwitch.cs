using System.Net;

namespace Wicked.Core.Engine;

/// <summary>
/// One narrowly scoped gateway transport exception: the authenticated tunnel
/// endpoint, on one protocol and port, reachable over the physical interface
/// while everything else is blocked. Never a hostname; callers resolve and
/// validate addresses before lockdown so no general DNS exception is needed.
/// </summary>
public sealed record GatewayEndpoint(IPAddress Address, ushort Port, byte Protocol)
{
    public const byte ProtocolTcp = 6;
    public const byte ProtocolUdp = 17;
}

/// <summary>
/// Desired kill-switch policy. A null <see cref="TunnelInterfaceLuid"/> means
/// the tunnel adapter does not exist yet: only loopback, DHCP and the gateway
/// exceptions are permitted, and the policy must be re-installed with the
/// verified tunnel LUID before any Connected state is reported.
/// </summary>
public sealed record KillSwitchPolicy(
    ulong? TunnelInterfaceLuid,
    IReadOnlyList<GatewayEndpoint> GatewayEndpoints)
{
    /// <summary>Bounded so every gateway permit has a stable, owned filter key.</summary>
    public const int MaxGatewayEndpoints = 4;

    public void Validate()
    {
        if (TunnelInterfaceLuid is 0)
            throw new ArgumentException("Tunnel interface LUID must not be zero.", nameof(TunnelInterfaceLuid));
        ArgumentNullException.ThrowIfNull(GatewayEndpoints);
        if (GatewayEndpoints.Count > MaxGatewayEndpoints)
            throw new ArgumentException(
                $"At most {MaxGatewayEndpoints} gateway endpoints are supported.", nameof(GatewayEndpoints));

        foreach (var endpoint in GatewayEndpoints)
        {
            ArgumentNullException.ThrowIfNull(endpoint);
            ArgumentNullException.ThrowIfNull(endpoint.Address);
            if (endpoint.Port == 0)
                throw new ArgumentException("Gateway endpoint port must not be zero.", nameof(GatewayEndpoints));
            if (endpoint.Protocol is not (GatewayEndpoint.ProtocolTcp or GatewayEndpoint.ProtocolUdp))
                throw new ArgumentException("Gateway endpoint protocol must be TCP or UDP.", nameof(GatewayEndpoints));
            // A loopback/unspecified/multicast "gateway" exception would either
            // be meaningless or widen the lockdown hole; refuse it outright.
            if (IPAddress.IsLoopback(endpoint.Address) ||
                endpoint.Address.Equals(IPAddress.Any) ||
                endpoint.Address.Equals(IPAddress.IPv6Any) ||
                endpoint.Address.Equals(IPAddress.None) ||
                endpoint.Address.IsIPv6Multicast ||
                (endpoint.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork &&
                 endpoint.Address.GetAddressBytes()[0] >= 224))
                throw new ArgumentException(
                    "Gateway endpoint address must be a unicast non-loopback address.", nameof(GatewayEndpoints));
        }
    }
}

public enum KillSwitchState
{
    /// <summary>State could not be read; unknown is never reported as protected.</summary>
    Unknown,
    NotInstalled,
    /// <summary>Some Wicked-owned filters exist but the IPv4+IPv6 block pair is incomplete.</summary>
    Partial,
    /// <summary>Both block filters (and any permits installed with them) are present.</summary>
    Installed
}

/// <summary>
/// Read-back kill-switch state. <see cref="EnforcementAvailable"/> mirrors the
/// feature gate, not the filter state: filters being present in a future
/// build still does not prove packet behavior until Windows tests pass.
/// </summary>
public sealed record KillSwitchStatus(
    KillSwitchState State,
    bool EnforcementAvailable,
    int FilterCount,
    string? SafeErrorCode,
    DateTimeOffset UpdatedAt);

/// <summary>Kill-switch failure with a stable, log-safe error code (no destinations, no user data).</summary>
public sealed class KillSwitchException(string errorCode, string message) : InvalidOperationException(message)
{
    public string ErrorCode { get; } = errorCode;
}

/// <summary>
/// Service-owned persistent traffic lockdown. Implementations must fail
/// closed: any partial install is an error, never a degraded "mostly
/// protected" state, and removal touches only Wicked-owned policy objects.
/// </summary>
public interface IKillSwitch
{
    /// <summary>
    /// Transactionally installs (or replaces) the persistent block-all policy
    /// with only loopback, DHCP, gateway and tunnel-interface permits.
    /// Gated off while <see cref="EngineFeatureFlags.KillSwitchEnforcementAvailable"/>
    /// is false; in that state it throws without touching WFP at all, so
    /// unproven code can never create a persistent policy on a user machine.
    /// </summary>
    Task InstallAsync(KillSwitchPolicy policy, CancellationToken cancellationToken, bool experimentalOptIn = false);

    /// <summary>
    /// Explicit cleanup of every Wicked-owned filter, sublayer and provider.
    /// Not gated: removing our own policy must always be possible, including
    /// recovery from a policy installed by a future proven build. Never call
    /// this as a side effect of service shutdown or a failed connect.
    /// </summary>
    Task RemoveAsync(CancellationToken cancellationToken);

    /// <summary>Reads back actual WFP state. Never throws; unknown stays unknown.</summary>
    Task<KillSwitchStatus> GetStatusAsync(CancellationToken cancellationToken);
}
