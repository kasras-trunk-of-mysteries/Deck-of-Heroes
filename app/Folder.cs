using System;
using System.IO;
using System.Reflection;

namespace DeckOfHeroes;

/// <summary>Where things live: everything a person cares about sits beside the exe, the browser's cache does not.</summary>
static class Folder {
	/// <summary>The folder the exe is in.</summary>
	public static readonly string Here = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location)!;

	public static readonly string Cache = Make(Environment.GetEnvironmentVariable("DOH_CACHE") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Program.Name));

	static string Memo => Path.Combine(Cache, "folder.txt");

	/// <summary>Another place chosen because the exe's own folder can't be written to.</summary>
	static string? Chosen {
		get {
			try { return File.Exists(Memo) ? File.ReadAllText(Memo).Trim() : null; } catch (IOException) { return null; }
		}
	}

	/// <summary>"Deck of Heroes Data", beside the exe unless that is impossible.</summary>
	public static string Data { get; private set; } = Path.Combine(Here, $"{Program.Name} Data");
	public static string Heroes => Path.Combine(Data, "characters");

	/// <summary>Returns why nothing can be written, or null when all is well.</summary>
	public static string? Open () {
		var beside = Path.Combine(Here, $"{Program.Name} Data");
		var why = Try(beside);
		if (why == null) { Data = beside; return null; }
		if (Chosen is {} other && Directory.Exists(other) && Try(Path.Combine(other, $"{Program.Name} Data")) == null) { Data = Path.Combine(other, $"{Program.Name} Data"); return null; }
		return why;
	}

	public static string? Choose (string parent) {
		var why = Try(Path.Combine(parent, $"{Program.Name} Data"));
		if (why == null) File.WriteAllText(Memo, parent);
		return why;
	}

	static string? Try (string dir) {
		try {
			var heroes = Path.Combine(dir, "characters");
			Directory.CreateDirectory(heroes);
			var probe = Path.Combine(heroes, $".{Guid.NewGuid():n}");
			File.WriteAllText(probe, "");
			File.Delete(probe);
			return null;
		} catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException) { return e.Message; }
	}

	static string Make (string dir) { Directory.CreateDirectory(dir); return dir; }
}
