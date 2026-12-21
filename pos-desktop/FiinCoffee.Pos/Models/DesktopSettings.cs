namespace FiinCoffee.Pos.Models;

public sealed class DesktopSettings
{
    public const string DefaultCloudBackendUrl = "https://fiin-gnfahebwetave4bg.eastasia-01.azurewebsites.net";

    public string BackendUrl { get; set; } = DefaultCloudBackendUrl;
    public string GitHubOwner { get; set; } = "bapp234";
    public string GitHubRepo { get; set; } = "CAFE_FIIN_LVTN";
    public string ReleaseTagPrefix { get; set; } = "pos-v";
    public int PreferredLocalPort { get; set; } = 4299;

    public string FullRepoName => $"{GitHubOwner}/{GitHubRepo}";
}
