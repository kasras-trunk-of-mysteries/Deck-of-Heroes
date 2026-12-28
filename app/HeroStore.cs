using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace DeckOfHeroes;

/// <summary>
/// One readable file per hero, named after them. Removed heroes move to a side folder, earlier versions of each hero lie in "earlier",
/// and what happens during play (lost Hit Points, spent spell slots) is kept in "play", so that it can't touch the hero.
/// </summary>
sealed class HeroStore {
	readonly Dictionary<string, string> files = new();
	static string Removed => Path.Combine(Folder.Heroes, "removed");
	static string Earlier (string id) => Path.Combine(Folder.Heroes, "earlier", Safe(id));
	static string Playing (string id) => Path.Combine(Folder.Heroes, "play", $"{Safe(id)}.json");
	static string Sheets => Path.Combine(Folder.Data, "sheets");
	/// <summary>Heroes whose damaged file was replaced by its latest copy when the table was laid.</summary>
	public List<string> Mended { get; } = new();
	static readonly Regex Id = new("\"id\"\\s*:\\s*\"([^\"]+)\"");

	public List<string> List () {
		files.Clear();
		Mended.Clear();
		var all = new List<string>();
		var hurt = new List<string>();
		foreach (var f in Directory.EnumerateFiles(Folder.Heroes, "*.json")) {
			string text;
			try { text = File.ReadAllText(f, Encoding.UTF8); } catch (IOException e) { Program.Log($"{f}: {e.Message}"); continue; }
			var id = Id.Match(text);
			if (!id.Success || !Reads(text)) { hurt.Add(f); continue; }
			// A copied file has the same id. It becomes a hero of its own, so that neither overwrites the other
			var own = id.Groups[1].Value;
			if (files.ContainsKey(own)) {
				own = Guid.NewGuid().ToString();
				text = Id.Replace(text, $"\"id\": \"{own}\"", 1);
				Write(f, text);
			}
			files[own] = f;
			all.Add(text);
		}
		foreach (var f in hurt) if (Mend(f) is {} text) all.Add(text); else Program.Log($"{f}: not a hero");
		return all;
	}

	static bool Reads (string text) {
		try { return new JavaScriptSerializer {MaxJsonLength = int.MaxValue}.DeserializeObject(text) is Dictionary<string, object>; } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return false; }
	}

	/// <summary>A file that can't be read, after a power cut for example, is put aside and its latest copy takes its place.</summary>
	string? Mend (string file) {
		var all = Path.Combine(Folder.Heroes, "earlier");
		if (!Directory.Exists(all)) return null;
		var stem = Stem(file);
		foreach (var dir in Directory.EnumerateDirectories(all)) {
			var text = Copies(dir).Select(f => File.ReadAllText(f, Encoding.UTF8)).FirstOrDefault(Reads);
			if (text == null || !Id.IsMatch(text)) continue;
			var id = Id.Match(text).Groups[1].Value;
			if (files.ContainsKey(id) || !string.Equals(Safe(NameOf(text)), stem, StringComparison.OrdinalIgnoreCase)) continue;
			Directory.CreateDirectory(Removed);
			File.Move(file, Free(Removed, $"{stem}, damaged"));
			Write(file, text);
			files[id] = file;
			Mended.Add(stem);
			return text;
		}
		return null;
	}
	static string NameOf (string text) => (new JavaScriptSerializer {MaxJsonLength = int.MaxValue}.DeserializeObject(text) as Dictionary<string, object>)?.TryGetValue("name", out var n) == true ? n as string ?? "" : "";

	// ---------------------------------------------------------------- earlier versions

	/// <summary>The copies of one hero, newest first. Their names are dates, so sorting by name sorts by time.</summary>
	static List<string> Copies (string dir) => Directory.Exists(dir) ? Directory.EnumerateFiles(dir, "*.json").OrderByDescending(Path.GetFileName, StringComparer.Ordinal).ToList() : new();

	/// <summary>Puts a dated copy of the hero, as it lies on the disk now, with its earlier versions.</summary>
	public void Keep (string id) {
		if (!files.TryGetValue(id, out var f) || !File.Exists(f)) return;
		var text = File.ReadAllText(f, Encoding.UTF8);
		var dir = Earlier(id);
		var had = Copies(dir);
		if (!Reads(text) || had.Count > 0 && File.ReadAllText(had[0], Encoding.UTF8) == text) return;
		Directory.CreateDirectory(dir);
		string to;
		for (var at = File.GetLastWriteTime(f); ; at = at.AddSeconds(1)) {
			to = Path.Combine(dir, at.ToString("yyyy-MM-dd HH.mm.ss", CultureInfo.InvariantCulture) + ".json");
			if (!File.Exists(to)) break;
		}
		Write(to, text);
		Thin(dir);
	}

	/// <summary>The newest forty stay, and before those the last one of each day.</summary>
	static void Thin (string dir) {
		var days = new HashSet<string>();
		foreach (var f in Copies(dir).Skip(40)) if (!days.Add(Path.GetFileName(f).Substring(0, 10)) || days.Count > 120) Retry(() => File.Delete(f));
	}

	public List<string> Versions (string id) => Copies(Earlier(id)).Select(f => File.ReadAllText(f, Encoding.UTF8)).ToList();

	// ---------------------------------------------------------------- play, and the finished sheet as a PDF

	public string? Play (string id) => File.Exists(Playing(id)) ? File.ReadAllText(Playing(id), Encoding.UTF8) : null;
	public void SavePlay (string id, string json) {
		Directory.CreateDirectory(Path.GetDirectoryName(Playing(id))!);
		Write(Playing(id), json);
	}

	/// <summary>Writes the sheet, over an older one of the same name. If that one is open in another program, the new one gets a number.</summary>
	public string SaveSheet (string name, byte[] pdf) {
		Directory.CreateDirectory(Sheets);
		for (var n = 1; ; n++) {
			var f = Path.Combine(Sheets, n == 1 ? $"{Safe(name)}.pdf" : $"{Safe(name)} ({n}).pdf");
			try { File.WriteAllBytes(f, pdf); return f; } catch (IOException) when (n < 20 && File.Exists(f)) { /* open somewhere */ }
		}
	}

	/// <summary>Opens a saved sheet with whatever reads PDFs on this PC. Nothing but such a sheet, whoever asks.</summary>
	public void OpenSheet (string file) {
		var f = Path.GetFullPath(file);
		if (string.Equals(Path.GetDirectoryName(f), Path.GetFullPath(Sheets), StringComparison.OrdinalIgnoreCase) && f.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) && File.Exists(f)) System.Diagnostics.Process.Start(f);
	}

	public void Save (string id, string name, string json) {
		Directory.CreateDirectory(Folder.Heroes);
		var want = Safe(name);
		files.TryGetValue(id, out var had);
		var stem = had == null ? null : Stem(had);
		var target = had != null && string.Equals(stem, want, StringComparison.OrdinalIgnoreCase) ? had : Free(Folder.Heroes, want);
		Write(target, json);
		if (had != null && had != target) Retry(() => File.Delete(had));
		files[id] = target;
	}

	public void Discard (string id) {
		if (!files.TryGetValue(id, out var f)) return;
		Directory.CreateDirectory(Removed);
		var to = Free(Removed, Path.GetFileNameWithoutExtension(f));
		Retry(() => File.Move(f, to));
		files[id] = to;
	}

	public void Restore (string id) {
		if (!files.TryGetValue(id, out var f) || !File.Exists(f)) throw new IOException("That hero's file is no longer there.");
		var to = Free(Folder.Heroes, Path.GetFileNameWithoutExtension(f));
		Retry(() => File.Move(f, to));
		files[id] = to;
	}

	/// <summary>Written beside the old file first, then swapped in, so a power cut can't leave half a hero.</summary>
	static void Write (string file, string text) {
		var part = file + ".part";
		Retry(() => {
			using (var s = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None)) {
				var b = new UTF8Encoding(false).GetBytes(text);
				s.Write(b, 0, b.Length);
				s.Flush(true);
			}
			if (File.Exists(file)) File.Replace(part, file, null); else File.Move(part, file);
		});
	}

	/// <summary>A file's name without the number that keeps it apart from another hero of the same name.</summary>
	static string Stem (string file) => Regex.Replace(Path.GetFileNameWithoutExtension(file), @" \(\d+\)$", "");

	static string Free (string dir, string stem) {
		for (var n = 1; ; n++) {
			var f = Path.Combine(dir, n == 1 ? $"{stem}.json" : $"{stem} ({n}).json");
			if (!File.Exists(f)) return f;
		}
	}

	static string Safe (string name) {
		var s = new string((name ?? "").Select(c => Path.GetInvalidFileNameChars().Contains(c) ? ' ' : c).ToArray());
		s = Regex.Replace(s, @"\s+", " ").Trim().TrimEnd('.');
		if (s.Length > 60) s = s.Substring(0, 60).Trim();
		return s.Length == 0 || Regex.IsMatch(s, @"^(con|prn|aux|nul|com\d|lpt\d)$", RegexOptions.IgnoreCase) ? "Unnamed hero" : s;
	}

	/// <summary>OneDrive and virus scanners hold files for a moment. A few short waits get past that.</summary>
	static void Retry (Action act) {
		for (var i = 0; ; i++) {
			try { act(); return; } catch (Exception e) when (i < 6 && e is IOException or UnauthorizedAccessException) { Thread.Sleep(40 << i); }
		}
	}
}
