using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DeckOfHeroes;

/// <summary>The window. It shows the interface and the rules from inside the exe and does what a page can't: files and folders.</summary>
sealed class Table : Form {
	// ".example" can never be a real site, so nothing here ever leaves the computer
	const string Home = "https://deck.example/";
	/// <summary>The colours of the place the table stands at: behind the page, the title bar, and what is written on it. The page names them, see places.ts.</summary>
	static Color night = Color.FromArgb(13, 8, 5), bar = Color.FromArgb(24, 14, 6), words = Color.FromArgb(240, 214, 146);

	WebView2 view = Fresh();
	static WebView2 Fresh () => new() {Dock = DockStyle.Fill, DefaultBackgroundColor = night};
	/// <summary>When Windows ended the browser under us, as it may when memory runs out.</summary>
	readonly List<DateTime> falls = new();
	readonly Dictionary<string, byte[]> pages = new(StringComparer.OrdinalIgnoreCase);
	readonly JavaScriptSerializer json = new() {MaxJsonLength = int.MaxValue};
	readonly HeroStore heroes = new();
	/// <summary>The rules data. It stays packed, and each file is read when the page asks for it.</summary>
	readonly ZipArchive rules = new(Program.Resource("rules.zip")!, ZipArchiveMode.Read);
	bool settled;

	public Table () {
		Text = Program.Name;
		Recall();
		BackColor = view.DefaultBackgroundColor = night;
		Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
		AutoScaleMode = AutoScaleMode.None;
		MinimumSize = new Size(720, 480);
		Place();
		Controls.Add(view);
		Load += async (_, _) => await Begin();
		FormClosing += Depart;
	}

	// ---------------------------------------------------------------- window

	void Place () {
		var area = Screen.FromPoint(Cursor.Position).WorkingArea;
		StartPosition = FormStartPosition.Manual;
		var w = Math.Min(area.Width, Math.Max(1000, area.Width * 86 / 100));
		var h = Math.Min(area.Height, Math.Max(640, area.Height * 90 / 100));
		Bounds = new Rectangle(area.X + (area.Width - w) / 2, area.Y + (area.Height - h) / 2, w, h);
		try {
			var s = File.ReadAllText(WindowFile).Split(' ');
			var r = new Rectangle(int.Parse(s[0]), int.Parse(s[1]), int.Parse(s[2]), int.Parse(s[3]));
			foreach (var screen in Screen.AllScreens) if (screen.WorkingArea.IntersectsWith(Rectangle.Inflate(r, -80, -40))) Bounds = r;
			if (s[4] == "max") WindowState = FormWindowState.Maximized;
		} catch (Exception e) when (e is IOException or FormatException or IndexOutOfRangeException or UnauthorizedAccessException or OverflowException) { /* first start, or an unreadable note: the default is fine */ }
	}
	static string WindowFile => Path.Combine(Folder.Cache, "window.txt");
	static string SettingsFile => Path.Combine(Folder.Cache, "settings.json");

	[DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute (IntPtr w, int what, ref int value, int size);
	protected override void OnHandleCreated (EventArgs e) {
		base.OnHandleCreated(e);
		Dress();
	}
	/// <summary>Windows 11 colours the title bar. Older ones only know light and dark.</summary>
	void Dress () {
		static int Win (Color c) => c.B << 16 | c.G << 8 | c.R;
		int dark = bar.GetBrightness() < .5f ? 1 : 0, caption = Win(bar), text = Win(words);
		DwmSetWindowAttribute(Handle, 20, ref dark, 4);
		DwmSetWindowAttribute(Handle, 35, ref caption, 4);
		DwmSetWindowAttribute(Handle, 36, ref text, 4);
	}
	static void Colours (object? from) {
		if (from is not Dictionary<string, object> d) return;
		Color At (string k, Color was) { try { return d.TryGetValue(k, out var v) && v is string s ? Color.FromArgb(255, ColorTranslator.FromHtml(s)) : was; } catch (Exception e) when (e is FormatException or ArgumentException || e.InnerException is FormatException) { return was; } }
		night = At("night", night); bar = At("bar", bar); words = At("text", words);
	}
	/// <summary>The colours of the last time, so that the empty window already has them.</summary>
	void Recall () {
		try { if (json.DeserializeObject(File.ReadAllText(SettingsFile)) is Dictionary<string, object> s && s.TryGetValue("window", out var w)) Colours(w); } catch (Exception e) when (e is IOException or ArgumentException or InvalidOperationException or UnauthorizedAccessException) { /* nothing saved yet */ }
	}

	async void Depart (object? sender, FormClosingEventArgs e) {
		if (settled || !Awake) { Remember(); return; }
		// Let the page hand over its last change first
		e.Cancel = true;
		settled = true;
		try { await Task.WhenAny(view.ExecuteScriptAsync("window.lastWords && window.lastWords()"), Task.Delay(800)); await Task.Delay(120); } catch (Exception x) { Program.Log(x.Message); }
		Close();
	}
	void Remember () {
		var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
		try { File.WriteAllText(WindowFile, $"{r.X} {r.Y} {r.Width} {r.Height} {(WindowState == FormWindowState.Maximized ? "max" : "normal")}"); } catch (IOException) { /* only a convenience */ }
	}

	// ---------------------------------------------------------------- opening

	async Task Begin () {
		try {
			if (pages.Count == 0) { ReadPages(); CoreWebView2Environment.SetLoaderDllFolderPath(Loader()); }
			var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Folder.Cache, "browser"));
			await view.EnsureCoreWebView2Async(env);
		} catch (WebView2RuntimeNotFoundException) {
			if (MessageBox.Show("This PC is missing a part of Windows called \"WebView2\", which draws the table. It is free and comes from Microsoft.\n\nOpen Microsoft's download page now? Afterwards, simply start Deck of Heroes again.", Program.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
				Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
			settled = true;
			Close();
			return;
		}
		var core = view.CoreWebView2;
		var s = core.Settings;
		s.AreDefaultContextMenusEnabled = false;
		s.AreDevToolsEnabled = false;
		s.AreBrowserAcceleratorKeysEnabled = false;
		s.IsStatusBarEnabled = false;
		s.IsZoomControlEnabled = false;
		s.IsPinchZoomEnabled = false;
		s.IsSwipeNavigationEnabled = false;
		s.IsGeneralAutofillEnabled = false;
		s.IsPasswordAutosaveEnabled = false;

		core.AddWebResourceRequestedFilter(Home + "*", CoreWebView2WebResourceContext.All);
		core.WebResourceRequested += (_, e) => {
			var name = Uri.UnescapeDataString(new Uri(e.Request.Uri).AbsolutePath.TrimStart('/'));
			if (name == "") name = "index.html";
			e.Response = (pages.TryGetValue(name, out var body) ? body : Rule(name)) is {} found
				? core.Environment.CreateWebResourceResponse(new MemoryStream(found), 200, "OK", $"Content-Type: {Mime(name)}\r\nCache-Control: no-cache")
				: core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
		};
		// The table is the only page there is
		core.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith(Home, StringComparison.Ordinal)) e.Cancel = true; };
		core.NewWindowRequested += (_, e) => e.Handled = true;
		core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
		core.ProcessFailed += (_, e) => { Program.Log($"browser: {e.ProcessFailedKind}"); if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.BrowserProcessExited) BeginInvoke(new Action(() => Again(e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited))); };
		core.WebMessageReceived += (_, e) => { if (e.Source.StartsWith(Home, StringComparison.Ordinal)) Answer(e.WebMessageAsJson); };
		core.Navigate(Home);
	}

	/// <summary>Sets the table again. Nothing is lost, because every change is saved at once. Only if it keeps falling over does the program give up, and says why.</summary>
	async void Again (bool whole) {
		if (IsDisposed || settled) return;
		falls.RemoveAll(t => t < DateTime.Now.AddMinutes(-1));
		falls.Add(DateTime.Now);
		if (falls.Count > 3) {
			settled = true;
			MessageBox.Show(this, "Windows keeps closing the part that draws the table. This happens when the PC runs out of memory, for example beside a big game.\n\nYour heroes are saved. Close something else, then start Deck of Heroes again.", Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
			Close();
			return;
		}
		try {
			if (!whole) { view.CoreWebView2.Reload(); return; }
			// A browser that is gone can't be woken, so a new one takes its place
			Controls.Remove(view);
			view.Dispose();
			view = Fresh();
			Controls.Add(view);
			await Begin();
		} catch (Exception e) {
			Program.Log($"again: {e}");
			if (!IsDisposed) { await Task.Delay(700); Again(true); }
		}
	}

	byte[]? Rule (string name) => name.StartsWith("rules/", StringComparison.Ordinal) && rules.GetEntry(name.Substring("rules/".Length)) is {} e ? Unpack(e) : null;

	static byte[] Unpack (ZipArchiveEntry e) {
		using var from = e.Open();
		using var to = new MemoryStream((int)e.Length);
		from.CopyTo(to);
		return to.ToArray();
	}

	void ReadPages () {
		using var zip = new ZipArchive(Program.Resource("ui.zip")!, ZipArchiveMode.Read);
		foreach (var e in zip.Entries) if (e.Name != "") pages[e.FullName.Replace('\\', '/')] = Unpack(e);
	}

	/// <summary>The one native file the browser component needs. It has to lie on disk, so it goes to the cache.</summary>
	static string Loader () {
		var kind = RuntimeInformation.ProcessArchitecture switch { Architecture.Arm64 => "arm64", Architecture.X86 => "x86", _ => "x64" };
		var dir = Path.Combine(Folder.Cache, "loader", $"{typeof(CoreWebView2Environment).Assembly.GetName().Version}-{kind}");
		var file = Path.Combine(dir, "WebView2Loader.dll");
		using var from = Program.Resource($"loader.{kind}")!;
		if (!File.Exists(file) || new FileInfo(file).Length != from.Length) {
			Directory.CreateDirectory(dir);
			using var to = File.Create(file);
			from.CopyTo(to);
		}
		return dir;
	}

	static string Mime (string name) => Path.GetExtension(name).ToLowerInvariant() switch {
		".html" => "text/html; charset=utf-8", ".js" => "text/javascript; charset=utf-8", ".css" => "text/css; charset=utf-8", ".webp" => "image/webp", ".svg" => "image/svg+xml", ".woff2" => "font/woff2", ".woff" => "font/woff", ".json" => "application/json", _ => "application/octet-stream",
	};

	// ---------------------------------------------------------------- what the page asks for

	async void Answer (string message) {
		var m = json.Deserialize<Dictionary<string, object?>>(message);
		string Arg (string k) => m.TryGetValue(k, out var v) ? v as string ?? "" : "";
		object? value = null;
		string? error = null;
		try {
			switch (Arg("op")) {
				case "start": value = Start(); break;
				case "chooseFolder": value = ChooseFolder(); break;
				case "list": value = new {heroes = heroes.List(), mended = heroes.Mended}; break;
				case "save": heroes.Save(Arg("hero"), Arg("name"), Arg("json")); break;
				case "keep": heroes.Keep(Arg("hero")); break;
				case "versions": value = heroes.Versions(Arg("hero")); break;
				case "play": value = heroes.Play(Arg("hero")); break;
				case "savePlay": heroes.SavePlay(Arg("hero"), Arg("json")); break;
				case "paper": view.DefaultBackgroundColor = Arg("on") == "yes" ? Color.White : night; break;
				case "pdf": value = heroes.SaveSheet(Arg("name"), await Pdf()); break;
				case "showFile": if (File.Exists(Arg("file"))) Process.Start("explorer.exe", $"/select,\"{Arg("file")}\""); break;
				case "discard": heroes.Discard(Arg("hero")); break;
				case "restore": heroes.Restore(Arg("hero")); break;
				case "dress": Colours(m["value"]); BackColor = view.DefaultBackgroundColor = night; Dress(); break;
				case "settings": File.WriteAllText(SettingsFile, json.Serialize(m["value"])); break;
				case "trouble": Program.Log(Arg("text")); break;
				case "openFolder": Process.Start("explorer.exe", $"\"{Folder.Heroes}\""); break;
				default: throw new InvalidOperationException($"Unknown request \"{Arg("op")}\"");
			}
		} catch (Exception e) {
			Program.Log($"{Arg("op")}: {e}");
			error = e.Message;
		}
		Send(new {id = m["id"], ok = error == null, value, error});
	}
	void Send (object what) { if (!IsDisposed && Awake) view.CoreWebView2.PostWebMessageAsJson(json.Serialize(what)); }
	/// <summary>Asking a browser that is gone for anything is an error, and a window must always be able to close.</summary>
	bool Awake { get { try { return view.CoreWebView2 != null; } catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException) { return false; } } }

	/// <summary>
	/// The page as it would be printed, with a table of contents that a phone can jump through.
	/// The window's own colour would fill the margins of the paper, so it is white for that moment. The page covers it, so nothing flickers.
	/// </summary>
	async Task<byte[]> Pdf () {
		var (w, h) = RegionInfo.CurrentRegion.IsMetric ? ("8.27", "11.69") : ("8.5", "11");
		view.DefaultBackgroundColor = Color.White;
		string made;
		try { made = await view.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.printToPDF", $"{{\"printBackground\":true,\"preferCSSPageSize\":true,\"generateTaggedPDF\":true,\"generateDocumentOutline\":true,\"paperWidth\":{w},\"paperHeight\":{h}}}"); } finally { view.DefaultBackgroundColor = night; }
		return Convert.FromBase64String((string)json.Deserialize<Dictionary<string, object>>(made)["data"]);
	}

	object Start () {
		var why = Folder.Open();
		object? settings = null;
		try { settings = json.DeserializeObject(File.ReadAllText(SettingsFile)); } catch (Exception e) when (e is IOException or ArgumentException) { /* nothing saved yet */ }
		return new {rules = Home + "rules/", state = why != null ? "blocked" : "ready", folder = why != null ? Folder.Here : Folder.Data, reason = why, settings};
	}

	object ChooseFolder () {
		using var ask = new FolderBrowserDialog {Description = "Where should your heroes be kept?", SelectedPath = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)};
		if (ask.ShowDialog(this) == DialogResult.OK && Folder.Choose(ask.SelectedPath) is {} why) MessageBox.Show(this, $"That folder can't be written to either.\n\n{why}", Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
		return Start();
	}
}
