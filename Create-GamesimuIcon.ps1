Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
function New-IconPng([int]$size, [string]$path) {
  $bmp = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.Clear([System.Drawing.Color]::Transparent)
  $r = [System.Drawing.Rectangle]::new(0, 0, $size, $size)
  $round = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $d = [single]($size * 0.22)
  $round.AddArc(0,0,$d,$d,180,90); $round.AddArc($size-$d,0,$d,$d,270,90); $round.AddArc($size-$d,$size-$d,$d,$d,0,90); $round.AddArc(0,$size-$d,$d,$d,90,90); $round.CloseFigure()
  $bg = [System.Drawing.Drawing2D.LinearGradientBrush]::new($r,[System.Drawing.Color]::FromArgb(8,14,39),[System.Drawing.Color]::FromArgb(31,75,190),35)
  $g.FillPath($bg,$round)
  $glow = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(40,72,174,255))
  $g.FillEllipse($glow,[single]($size*.16),[single]($size*.07),[single]($size*.72),[single]($size*.64))
  # Two distinct white console plates, angled inward around a blue center.
  $white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(247,250,255))
  $left = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $left.AddPolygon([System.Drawing.PointF[]]@([System.Drawing.PointF]::new($size*.28,$size*.13),[System.Drawing.PointF]::new($size*.43,$size*.18),[System.Drawing.PointF]::new($size*.45,$size*.68),[System.Drawing.PointF]::new($size*.34,$size*.77),[System.Drawing.PointF]::new($size*.28,$size*.70)))
  $g.FillPath($white,$left)
  $right = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $right.AddPolygon([System.Drawing.PointF[]]@([System.Drawing.PointF]::new($size*.57,$size*.18),[System.Drawing.PointF]::new($size*.72,$size*.12),[System.Drawing.PointF]::new($size*.72,$size*.70),[System.Drawing.PointF]::new($size*.66,$size*.77),[System.Drawing.PointF]::new($size*.55,$size*.68)))
  $g.FillPath($white,$right)
  $blue = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(74,185,255))
  $g.FillRectangle($blue,[single]($size*.47),[single]($size*.23),[single]($size*.07),[single]($size*.48))
  $base = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(10,18,42))
  $g.FillRectangle($base,[single]($size*.26),[single]($size*.77),[single]($size*.48),[single]($size*.045))
  $font = [System.Drawing.Font]::new('Segoe UI Semibold',[single]($size*.13),[System.Drawing.FontStyle]::Bold,[System.Drawing.GraphicsUnit]::Pixel)
  $format = [System.Drawing.StringFormat]::new(); $format.Alignment=[System.Drawing.StringAlignment]::Center; $format.LineAlignment=[System.Drawing.StringAlignment]::Center
  $g.DrawString('PS5',$font,$white,[System.Drawing.RectangleF]::new(0,[single]($size*.81),$size,[single]($size*.17)),$format)
  $bmp.Save($path,[System.Drawing.Imaging.ImageFormat]::Png)
  $font.Dispose();$format.Dispose();$bg.Dispose();$glow.Dispose();$white.Dispose();$blue.Dispose();$base.Dispose();$left.Dispose();$right.Dispose();$round.Dispose();$g.Dispose();$bmp.Dispose()
}
New-IconPng 512 (Join-Path $root 'ps5-app-512.png')
New-IconPng 192 (Join-Path $root 'ps5-app-192.png')
New-IconPng 256 (Join-Path $root 'gamesimu-ps5.ico.png')
# ICO files can contain PNG frames. Include 256px and 48px for Windows shortcut shells.
New-IconPng 48 (Join-Path $root 'gamesimu-ps5-48.png')
$frames = [System.Collections.Generic.List[byte[]]]::new()
$frames.Add([System.IO.File]::ReadAllBytes((Join-Path $root 'gamesimu-ps5.ico.png')))
$frames.Add([System.IO.File]::ReadAllBytes((Join-Path $root 'gamesimu-ps5-48.png')))
$ico = [System.IO.MemoryStream]::new()
$writer = [System.IO.BinaryWriter]::new($ico)
$writer.Write([UInt16]0); $writer.Write([UInt16]1); $writer.Write([UInt16]$frames.Count)
$offset = 6 + 16 * $frames.Count
for ($i = 0; $i -lt $frames.Count; $i++) {
  $dimension = if ($i -eq 0) { 0 } else { 48 }
  $writer.Write([Byte]$dimension); $writer.Write([Byte]$dimension); $writer.Write([Byte]0); $writer.Write([Byte]0)
  $writer.Write([UInt16]1); $writer.Write([UInt16]32); $writer.Write([UInt32]$frames[$i].Length); $writer.Write([UInt32]$offset)
  $offset += $frames[$i].Length
}
foreach ($frame in $frames) { $writer.Write($frame) }
[System.IO.File]::WriteAllBytes((Join-Path $root 'gamesimu-ps5.ico'), $ico.ToArray())
$writer.Dispose(); $ico.Dispose()
Copy-Item -LiteralPath (Join-Path $root 'ps5-app-192.png') -Destination (Join-Path $root 'favicon.png') -Force
Remove-Item -LiteralPath (Join-Path $root 'gamesimu-ps5.ico.png'), (Join-Path $root 'gamesimu-ps5-48.png') -Force
Write-Output 'Icon, favicon, and PWA PNG assets created.'