# Runs a command on a desktop of its own that nobody sees, so that the windows of the real exe never cover or interrupt what someone is doing.
#   powershell -ExecutionPolicy Bypass -File tests/exe/quiet.ps1 "node tests/exe/run.mjs" build/exe.log
param([string]$command, [string]$log = "build/exe.log")
Add-Type @"
using System; using System.ComponentModel; using System.Runtime.InteropServices;
public static class Quiet {
	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Info { public int cb; public string r1, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
	[StructLayout(LayoutKind.Sequential)] struct Made { public IntPtr process, thread; public int pid, tid; }
	[DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop (string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
	[DllImport("user32.dll")] static extern bool CloseDesktop (IntPtr desktop);
	[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess (string app, System.Text.StringBuilder line, IntPtr a, IntPtr b, bool inherit, uint flags, IntPtr env, string dir, ref Info info, out Made made);
	[DllImport("kernel32.dll")] static extern uint WaitForSingleObject (IntPtr h, uint ms);
	[DllImport("kernel32.dll")] static extern bool GetExitCodeProcess (IntPtr h, out int code);
	public static int Run (string line, string dir) {
		IntPtr desktop = CreateDesktop("deck-of-heroes-tests", IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
		if (desktop == IntPtr.Zero) throw new Win32Exception();
		Info info = new Info(); info.cb = Marshal.SizeOf(info); info.desktop = @"WinSta0\deck-of-heroes-tests"; Made made;
		// 0x4000: below normal priority, handed on to every child. 0x08000000: no console window
		if (!CreateProcess(null, new System.Text.StringBuilder(line), IntPtr.Zero, IntPtr.Zero, false, 0x4000 | 0x08000000, IntPtr.Zero, dir, ref info, out made)) throw new Win32Exception();
		WaitForSingleObject(made.process, 0xFFFFFFFF); int code; GetExitCodeProcess(made.process, out code); CloseDesktop(desktop); return code;
	}
}
"@
$env:DOH_QUIET = "1"
$code = [Quiet]::Run("cmd.exe /d /c `"$command > `"$log`" 2>&1`"", (Get-Location).Path)
Get-Content $log
exit $code
