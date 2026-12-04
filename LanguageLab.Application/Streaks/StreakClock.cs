namespace LanguageLab.Application.Streaks;

/// <summary>
/// The streak's calendar: a day is a calendar day in the learner's time zone, reminded about in
/// the evening and open for making up until noon the next day. Pure — an instant and a zone in.
/// </summary>
public static class StreakClock
{
    public const int ReminderHour = 20;
    public const int GraceEndHour = 12;

    /// <summary>The longest IANA id is half this; it is also the width of the column.</summary>
    public const int MaxTimeZoneIdLength = 64;

    /// <summary>
    /// Names browsers still report for zones the tz database has renamed. The .NET images are
    /// Ubuntu, which ships the old names only in tzdata-legacy.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> RenamedZones = new Dictionary<string, string>
    {
        ["Africa/Asmera"] = "Africa/Asmara",
        ["America/Buenos_Aires"] = "America/Argentina/Buenos_Aires",
        ["America/Catamarca"] = "America/Argentina/Catamarca",
        ["America/Coral_Harbour"] = "America/Atikokan",
        ["America/Cordoba"] = "America/Argentina/Cordoba",
        ["America/Godthab"] = "America/Nuuk",
        ["America/Indianapolis"] = "America/Indiana/Indianapolis",
        ["America/Jujuy"] = "America/Argentina/Jujuy",
        ["America/Louisville"] = "America/Kentucky/Louisville",
        ["America/Mendoza"] = "America/Argentina/Mendoza",
        ["Asia/Calcutta"] = "Asia/Kolkata",
        ["Asia/Katmandu"] = "Asia/Kathmandu",
        ["Asia/Rangoon"] = "Asia/Yangon",
        ["Asia/Saigon"] = "Asia/Ho_Chi_Minh",
        ["Atlantic/Faeroe"] = "Atlantic/Faroe",
        ["Europe/Kiev"] = "Europe/Kyiv",
        ["Pacific/Enderbury"] = "Pacific/Kanton",
        ["Pacific/Ponape"] = "Pacific/Pohnpei",
        ["Pacific/Truk"] = "Pacific/Chuuk",
    };

    public static string CurrentZoneId(string timeZoneId) => RenamedZones.GetValueOrDefault(timeZoneId, timeZoneId);

    /// <summary>
    /// The id comes from the browser. The system lookup reads a file named after it on Linux, so
    /// anything too long or with a dot in it — no IANA id has one — is refused before that.
    /// </summary>
    public static bool IsKnownZone(string? timeZoneId) =>
        !string.IsNullOrWhiteSpace(timeZoneId)
        && timeZoneId.Length <= MaxTimeZoneIdLength
        && !timeZoneId.Contains('.')
        && Find(timeZoneId) != null;

    /// <summary>An unknown or missing zone reads as UTC.</summary>
    public static DateTime LocalNow(DateTime nowUtc, string? timeZoneId) =>
        TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc), Zone(timeZoneId));

    public static DateOnly LocalDate(DateTime nowUtc, string? timeZoneId) =>
        DateOnly.FromDateTime(LocalNow(nowUtc, timeZoneId));

    public static bool InReminderWindow(DateTime localNow) => localNow.Hour >= ReminderHour;

    public static bool InGraceWindow(DateTime localNow) => localNow.Hour < GraceEndHour;

    /// <summary>The instant a missed day can no longer be made up: noon, wall clock, on the next day.</summary>
    public static DateTime GraceEndUtc(DateOnly missedDay, string? timeZoneId) =>
        TimeZoneInfo.ConvertTimeToUtc(
            missedDay.AddDays(1).ToDateTime(new TimeOnly(GraceEndHour, 0), DateTimeKind.Unspecified),
            Zone(timeZoneId));

    private static TimeZoneInfo Zone(string? timeZoneId) =>
        (string.IsNullOrWhiteSpace(timeZoneId) ? null : Find(timeZoneId)) ?? TimeZoneInfo.Utc;

    /// <summary>The zone under the name given, or under its current one where only that is installed.</summary>
    private static TimeZoneInfo? Find(string timeZoneId) =>
        TimeZoneInfo.TryFindSystemTimeZoneById(timeZoneId, out var zone)
        || TimeZoneInfo.TryFindSystemTimeZoneById(CurrentZoneId(timeZoneId), out zone)
            ? zone
            : null;
}
