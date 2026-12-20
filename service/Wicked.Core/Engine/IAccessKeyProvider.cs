namespace Wicked.Core.Engine;

/// <summary>
/// Service-side boundary for retrieving VPN credentials. Implementations must
/// never expose secrets to the renderer, command line, or application logs.
/// </summary>
public interface IAccessKeyProvider
{
    Task<string> GetAccessKeyAsync(string reference, CancellationToken cancellationToken);
}

/// <summary>
/// Deliberately unavailable until a DPAPI-backed store with restrictive
/// ProgramData ACLs and a secure provisioning workflow is implemented.
/// </summary>
public sealed class UnconfiguredAccessKeyProvider : IAccessKeyProvider
{
    public Task<string> GetAccessKeyAsync(string reference, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();

        if (!string.Equals(reference, "vault:VpnHoodAccessKey", StringComparison.Ordinal))
            throw new ArgumentException("Unsupported credential reference.", nameof(reference));

        throw new InvalidOperationException(
            "The Wicked VPN credential store has not been provisioned on this machine.");
    }
}
