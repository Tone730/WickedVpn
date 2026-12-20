namespace Wicked.Core.Engine;

/// <summary>
/// Service-side boundary for retrieving VPN credentials. Implementations must
/// never expose secrets to the renderer, command line, or application logs.
/// </summary>
public interface IAccessKeyProvider
{
    Task<string> GetAccessKeyAsync(string reference, CancellationToken cancellationToken);
}
