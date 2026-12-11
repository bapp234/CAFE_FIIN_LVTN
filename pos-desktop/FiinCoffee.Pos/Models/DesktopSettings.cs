namespace FiinCoffee.Pos.Models;

public sealed class DesktopSettings
{
    public string BackendUrl { get; set; } = "http://localhost:5107";
    public string GitHubOwner { get; set; } = "bapp234";
    public string GitHubRepo { get; set; } = "CAFE_FIIN_LVTN";
    public string ReleaseTagPrefix { get; set; } = "pos-v";
    public int PreferredLocalPort { get; set; } = 4299;

    public string FullRepoName => $"{GitHubOwner}/{GitHubRepo}";
}
