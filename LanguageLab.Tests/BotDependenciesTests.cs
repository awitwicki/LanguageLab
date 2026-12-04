using System.Text.RegularExpressions;
using LanguageLab.Infrastructure.Database;

namespace LanguageLab.Tests;

public class BotDependenciesTests
{
    /// <summary>
    /// The bot gets only what flows through project references — not the API's or the tests' own
    /// packages. If it resolves an older assembly than Infrastructure was compiled against, every
    /// database call fails at run time while the build and the tests stay green.
    /// </summary>
    [Theory]
    [InlineData("Microsoft.EntityFrameworkCore")]
    [InlineData("Microsoft.EntityFrameworkCore.Relational")]
    public void The_bot_ships_the_database_assemblies_infrastructure_was_built_against(string assembly)
    {
        var needed = typeof(ApplicationDbContext).Assembly.GetReferencedAssemblies()
            .Single(a => a.Name == assembly).Version!;
        var deps = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "LanguageLab.TgBot.deps.json"));

        var shipped = Version.Parse(Regex.Match(deps, $"\"{Regex.Escape(assembly)}/([0-9.]+)\"").Groups[1].Value);

        Assert.True(
            shipped >= new Version(needed.Major, needed.Minor, needed.Build),
            $"The bot ships {assembly} {shipped}, but Infrastructure needs {needed}.");
    }
}
