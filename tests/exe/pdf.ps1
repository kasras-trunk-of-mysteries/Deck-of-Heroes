# Draws every page of a PDF with Windows' own reader, and says for each: colour of the paper's edge, darkest colour on it.
# powershell -File tests/exe/pdf.ps1 -pdf sheet.pdf     (pictures land beside the PDF)
param([string]$pdf, [int]$width = 900)
Add-Type -AssemblyName System.Runtime.WindowsRuntime, System.Drawing
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$m = [System.WindowsRuntimeSystemExtensions].GetMethods()
$asOp = ($m | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$asAct = ($m | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Wait-Op($op, $type) { $t = $asOp.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }
$f = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path $pdf).Path)) ([Windows.Storage.StorageFile])
$d = Wait-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($f)) ([Windows.Data.Pdf.PdfDocument])
for ($i = 0; $i -lt $d.PageCount; $i++) {
	$page = $d.GetPage($i); $s = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
	$o = New-Object Windows.Data.Pdf.PdfPageRenderOptions; $o.DestinationWidth = $width
	$asAct.Invoke($null, @($page.RenderToStreamAsync($s, $o))).Wait()
	$net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($s.GetInputStreamAt(0))
	$out = [IO.File]::Create("$($pdf -replace '\.pdf$','')-$($i+1).png"); $net.CopyTo($out); $out.Close()
	$b = New-Object System.Drawing.Bitmap $out.Name
	$dark = 1.0; for ($y = 2; $y -lt $b.Height; $y += 3) { for ($x = 2; $x -lt $b.Width; $x += 3) { $l = $b.GetPixel($x, $y).GetBrightness(); if ($l -lt $dark) { $dark = $l } } }
	"$($b.GetPixel(4, 4).Name) $([math]::Round($dark * 100))"
	$b.Dispose()
}
