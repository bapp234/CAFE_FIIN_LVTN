using System.IO;
using FiinCoffee.Pos.Models;
using FiinCoffee.Pos.Services;
using Xunit;

namespace FiinCoffee.Pos.Tests;

public sealed class PosUpdaterTests
{
    [Theory]
    [InlineData("pos-v1.0.1", "1.0.1")]
    [InlineData("v2.3.4+commit123", "2.3.4")]
    [InlineData("1.5.0-beta.1", "1.5.0")]
    [InlineData("", "0.0.0")]
    public void NormalizeVersion_StripsPrefixesAndMetadata(string input, string expected)
    {
        Assert.Equal(expected, PosVersionValidator.NormalizeVersion(input));
    }

    [Theory]
    [InlineData("1.0.0", "pos-v1.0.1", true)]
    [InlineData("1.0.9", "pos-v1.1.0", true)]
    [InlineData("1.2.0", "pos-v1.2.0", false)]
    [InlineData("1.2.5", "pos-v1.2.4", false)]
    [InlineData("1.0.0", "invalid-tag", false)]
    public void IsNewerVersion_EvaluatesSemVerCorrectly(string current, string candidate, bool expected)
    {
        Assert.Equal(expected, PosVersionValidator.IsNewerVersion(current, candidate));
    }

    [Fact]
    public void VerifyFileSha256_DetectsValidAndTamperedChecksum()
    {
        var tempFile = Path.GetTempFileName();
        try
        {
            File.WriteAllText(tempFile, "FiinCoffee POS Release Payload");
            var actualHash = PosVersionValidator.ComputeFileSha256(tempFile);

            Assert.True(PosVersionValidator.VerifyFileSha256(tempFile, actualHash));
            Assert.True(PosVersionValidator.VerifyFileSha256(tempFile, actualHash.ToUpperInvariant()));
            Assert.False(PosVersionValidator.VerifyFileSha256(tempFile, new string('0', 64)));
        }
        finally
        {
            if (File.Exists(tempFile)) File.Delete(tempFile);
        }
    }

    [Fact]
    public void SelectLatestPosRelease_IgnoresDraftsPrereleasesAndNonPosTags()
    {
        var releases = new List<GitHubReleaseDto>
        {
            new() { TagName = "v9.9.9", Draft = false, Prerelease = false },
            new() { TagName = "pos-v2.0.0", Draft = true, Prerelease = false },
            new() { TagName = "pos-v1.5.0-beta", Draft = false, Prerelease = true },
            new() { TagName = "pos-v1.0.2", Draft = false, Prerelease = false },
            new() { TagName = "pos-v1.0.10", Draft = false, Prerelease = false },
        };

        var latest = GitHubUpdateService.SelectLatestPosRelease(releases, "pos-v");

        Assert.NotNull(latest);
        Assert.Equal("pos-v1.0.10", latest.TagName);
    }

    [Fact]
    public void DesktopSettingsService_PersistsAndNormalizesBackendUrl()
    {
        var tempDir = Path.Combine(Path.GetTempPath(), $"fiin-pos-test-{Guid.NewGuid():N}");
        var settingsFile = Path.Combine(tempDir, "pos-desktop.json");
        try
        {
            var svc = new DesktopSettingsService(settingsFile);
            svc.SaveBackendUrl("http://192.168.1.50:5107///");

            var reloaded = new DesktopSettingsService(settingsFile);
            Assert.Equal("http://192.168.1.50:5107", reloaded.Current.BackendUrl);
            Assert.Throws<ArgumentException>(() => svc.SaveBackendUrl("ftp://invalid-host"));
        }
        finally
        {
            if (Directory.Exists(tempDir)) Directory.Delete(tempDir, recursive: true);
        }
    }
}
