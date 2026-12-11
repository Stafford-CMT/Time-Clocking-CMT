# Makes Time Slide tile pictures in the style of Stafford's Site/Software/Shop pictures:
# 1280x720 white, grey ring with blue Clifford C, grey divider, blue word(s), grey+blue bars at the bottom.
# The ring/C/divider/bars are copied pixel-for-pixel from the original Site picture.
# Usage: edit $labels in the make section, then:
#   powershell -ExecutionPolicy Bypass -File make-tile-pictures.ps1 -Mode make -OutDir <folder>
param([string]$Mode = 'compare', [string]$OutDir = '', [string]$FontFile = 'segoeuib.ttf')
Add-Type -AssemblyName System.Drawing
$img = $PSScriptRoot
$pfc = New-Object System.Drawing.Text.PrivateFontCollection
$pfc.AddFontFile("C:\Windows\Fonts\$FontFile")
$fam = $pfc.Families[0]
$blue = [System.Drawing.Color]::FromArgb(27,69,150)
$Sq = 0.967   # the original Segoe pictures are squeezed to 96.7% width; Montserrat (standard design) is not squeezed
$site = [System.Drawing.Bitmap]::FromFile("$img\site.png")

function PathFor([string]$text, [float]$em) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $p.FillMode = [System.Drawing.Drawing2D.FillMode]::Winding   # Montserrat letters overlap their own pieces: Alternate would punch holes
  $p.AddString($text, $fam, 1, $em, (New-Object System.Drawing.PointF(0,0)), [System.Drawing.StringFormat]::GenericTypographic)
  return $p
}

# Site layout: logo group (ring x 170..550, divider at 610) and text starting at x=681, cap-centred on y~362.
# Software layout: same group moved 90px left, text 2/3 size.
function Make([string[]]$lines, [float]$em, [int]$shift, [int]$textX) {
  $bmp = New-Object System.Drawing.Bitmap 1280, 720
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'NearestNeighbor'; $g.PixelOffsetMode = 'Half'
  $g.Clear([System.Drawing.Color]::White)
  # logo group: x 160..630, y 160..560 of the Site picture
  # ring + C (x 160..560), then the divider (x 595..625) -- in the Software picture the divider moves 12px more than the ring
  $g.DrawImage($site, (New-Object System.Drawing.Rectangle (160 - $shift), 160, 400, 400), (New-Object System.Drawing.Rectangle 160, 160, 400, 400), 'Pixel')
  $dshift = if ($shift -gt 0) { $shift + 12 } else { 0 }
  $g.DrawImage($site, (New-Object System.Drawing.Rectangle (595 - $dshift), 160, 30, 400), (New-Object System.Drawing.Rectangle 595, 160, 30, 400), 'Pixel')
  # bottom bars
  $g.DrawImage($site, (New-Object System.Drawing.Rectangle 0, 670, 1280, 50), (New-Object System.Drawing.Rectangle 0, 670, 1280, 50), 'Pixel')
  # text: cap height of H for this em, lines spaced by 1.25 cap heights... baseline-based
  $hb = (PathFor 'H' $em).GetBounds()
  $cap = $hb.Height; $capTop = $hb.Top
  $gap = [math]::Round($cap * 0.55)
  $block = $lines.Count * $cap + ($lines.Count - 1) * $gap
  $top = 362 - $block / 2
  $brush = New-Object System.Drawing.SolidBrush $blue
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $p = PathFor $lines[$i] $em
    $b = $p.GetBounds()
    $m = New-Object System.Drawing.Drawing2D.Matrix
    # the originals are ~3.3% narrower than Segoe UI Bold: squeeze horizontally
    $m.Translate($textX, $top + $i * ($cap + $gap) - $capTop)
    $m.Scale($Sq, 1)
    $m.Translate(-$b.Left, 0)
    $p.Transform($m)
    $g.FillPath($brush, $p)
  }
  $g.Dispose()
  return $bmp
}

function Diff($a, $b) {
  $n = 0; $t = 0
  for ($y = 150; $y -lt 520; $y += 2) { for ($x = 500; $x -lt 1279; $x += 2) {
    $ca = $a.GetPixel($x,$y); $cb = $b.GetPixel($x,$y)
    $ia = $ca.R -lt 150; $ib = $cb.R -lt 150
    if ($ia -or $ib) { $t++; if ($ia -ne $ib) { $n++ } } } }
  return "{0:P1} of ink pixels differ" -f ($n / [math]::Max($t,1))
}

function W([string]$t, [float]$em) { return (PathFor $t $em).GetBounds().Width * $Sq }

# ---- Standard design (11 Dec 2026): smaller ring, ONE text size for every picture, the suffix description wrapped onto up to 3 lines.
$StdLogo = 0.62          # ring + C at 62% of the Site picture's size
$StdLeft = 90            # ring's left edge
$StdTextRight = 1200     # text never goes past here
$StdMaxLines = 3
$StdCentreY = 345        # middle of the white area above the bars

function Wrap([string]$t, [float]$em, [float]$width) {
  $lines = @(); $cur = ''
  foreach ($word in $t -split ' ') {
    $try = if ($cur) { "$cur $word" } else { $word }
    if ((W $try $em) -le $width -or -not $cur) { $cur = $try } else { $lines += $cur; $cur = $word }
  }
  return @($lines + $cur)
}

function StdGeometry {
  $ring = 400 * $StdLogo
  $divX = $StdLeft + $ring + 40 * $StdLogo * 1.6
  $textX = $divX + 30 * $StdLogo + 55
  return @{ ring = $ring; divX = $divX; textX = $textX; width = $StdTextRight - $textX }
}

function MakeStd([string[]]$lines, [float]$em) {
  $geo = StdGeometry
  $bmp = New-Object System.Drawing.Bitmap 1280, 720
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'Half'
  $g.Clear([System.Drawing.Color]::White)
  $top = $StdCentreY - $geo.ring / 2
  $g.DrawImage($site, (New-Object System.Drawing.RectangleF $StdLeft, $top, $geo.ring, $geo.ring), (New-Object System.Drawing.RectangleF 160, 160, 400, 400), 'Pixel')
  $g.DrawImage($site, (New-Object System.Drawing.RectangleF $geo.divX, $top, (30 * $StdLogo), $geo.ring), (New-Object System.Drawing.RectangleF 595, 160, 30, 400), 'Pixel')
  $g.InterpolationMode = 'NearestNeighbor'
  $g.DrawImage($site, (New-Object System.Drawing.Rectangle 0, 670, 1280, 50), (New-Object System.Drawing.Rectangle 0, 670, 1280, 50), 'Pixel')
  $hb = (PathFor 'H' $em).GetBounds(); $cap = $hb.Height; $capTop = $hb.Top
  $gap = [math]::Round($cap * 0.55)
  $block = $lines.Count * $cap + ($lines.Count - 1) * $gap
  $y0 = $StdCentreY - $block / 2
  $brush = New-Object System.Drawing.SolidBrush $blue
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $p = PathFor $lines[$i] $em; $b = $p.GetBounds()
    $m = New-Object System.Drawing.Drawing2D.Matrix
    $m.Translate($geo.textX, $y0 + $i * ($cap + $gap) - $capTop); $m.Scale($Sq, 1); $m.Translate(-$b.Left, 0)
    $p.Transform($m); $g.FillPath($brush, $p)
  }
  $g.Dispose(); return $bmp
}

# Sentence case like Time Slide's suffix descriptions ("SHOP COMMISSIONING" -> "Shop commissioning"); Clifford keeps its capital.
function Sentence([string]$t) { $s = $t.Trim().ToLower(); $s = $s.Substring(0,1).ToUpper() + $s.Substring(1); return ($s -replace '\bclifford\b', 'Clifford') }

# The largest single text size at which EVERY description fits in $StdMaxLines lines.
function StdEm([string[]]$texts) {
  $geo = StdGeometry
  for ($em = 120; $em -gt 20; $em -= 1) {
    $ok = $true
    foreach ($t in $texts) { if ((Wrap $t $em $geo.width).Count -gt $StdMaxLines -or ((Wrap $t $em $geo.width) | Where-Object { (W $_ $em) -gt $geo.width })) { $ok = $false; break } }
    if ($ok) { return $em }
  }
  return 20
}

if ($Mode -eq 'standard') {
  # Standard design text: Montserrat Bold (same font as the app), kept beside this script, not squeezed
  $pfc2 = New-Object System.Drawing.Text.PrivateFontCollection; $pfc2.AddFontFile("$PSScriptRoot\Montserrat-Bold.ttf"); $fam = $pfc2.Families[0]; $Sq = 1.0
  # code -> description exactly as CMS gives it, from the list the server uses. Writes <CODE>.png beside that list;
  # -OutDir (optional) gets a contact sheet to check them at tile size.
  $assets = Join-Path $PSScriptRoot '..\..\server\assets\tile-pictures'
  $json = Get-Content (Join-Path $assets 'standard.json') -Raw | ConvertFrom-Json
  $std = [ordered]@{}; $json.PSObject.Properties | ForEach-Object { $std[$_.Name] = $_.Value }
  $texts = @($std.Values | ForEach-Object { Sentence $_ })
  $em = StdEm $texts
  $geo = StdGeometry
  "one text size for all: em $em, text box $([math]::Round($geo.width))px wide"
  # contact sheet: each picture at 320x180, the size range a tile shows it at, with its code underneath
  $cols = 3; $tw = 320; $th = 180; $lab = 28
  $rows = [math]::Ceiling($std.Count / $cols)
  $sheet = New-Object System.Drawing.Bitmap ($cols * ($tw + 20) + 20), ($rows * ($th + $lab + 16) + 20)
  $sg = [System.Drawing.Graphics]::FromImage($sheet); $sg.Clear([System.Drawing.Color]::FromArgb(235,240,239)); $sg.InterpolationMode = 'HighQualityBicubic'; $sg.SmoothingMode = 'AntiAlias'
  $f = New-Object System.Drawing.Font 'Segoe UI', 11
  $i = 0
  foreach ($code in $std.Keys) {
    $text = Sentence $std[$code]
    $lines = Wrap $text $em $geo.width
    $bmp = MakeStd $lines $em
    $bmp.Save((Join-Path $assets "$code.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $x = 20 + ($i % $cols) * ($tw + 20); $y = 20 + [math]::Floor($i / $cols) * ($th + $lab + 16)
    $sg.DrawImage($bmp, $x, $y, $tw, $th)
    $sg.DrawString("$code  $text", $f, [System.Drawing.Brushes]::Black, $x, $y + $th + 4)
    $bmp.Dispose(); $i++
  }
  if ($OutDir) { $sheet.Save("$OutDir\std-sheet.png", [System.Drawing.Imaging.ImageFormat]::Png) }
  "$($std.Count) pictures written to $((Resolve-Path $assets).Path)"
  exit
}

if ($Mode -eq 'make') {
  $pS = PathFor 'Site' 100; $big = 100 * 172 / $pS.GetBounds().Height        # Site/Shop size
  $pW = PathFor 'Software' 100; $small = 100 * 113 / $pW.GetBounds().Height  # Software size
  $labels = [ordered]@{ 'long-lead' = 'Long lead'; 'project-management' = 'Project management'; 'test-material' = 'Test material'; 'guarantee-work' = 'Guarantee work'; 'layout' = 'Layout' }
  foreach ($k in $labels.Keys) {
    $t = $labels[$k]
    if (681 + (W $t $big) -le 1200) { $bmp = Make @($t) $big 0 681; $how = 'Site size' }
    elseif (563 + (W $t ($small * 0.8)) -le 1160) {
      $em = [math]::Min($small, $small * (1160 - 563) / (W $t $small))
      $bmp = Make @($t) $em 90 563; $how = "one line, em $([math]::Round($em))"
    }
    else {
      $lines = $t -split ' ', 2
      $em = $small * 0.85
      $widest = ($lines | ForEach-Object { W $_ $small } | Measure-Object -Maximum).Maximum
      $em = [math]::Min($em, $small * (1160 - 563) / $widest)
      $bmp = Make $lines $em 90 563; $how = "two lines, em $([math]::Round($em))"
    }
    $bmp.Save("$OutDir\$k.png", [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
    "$k : $how"
  }
  exit
}

if ($Mode -eq 'compare') {
  # em chosen so "Site" ink height matches (172px from i-dot to baseline)
  $p = PathFor 'Site' 100; $em = 100 * 172 / $p.GetBounds().Height
  $siteNew = Make @('Site') $em 0 681
  $shopNew = Make @('Shop') $em 0 681
  $p = PathFor 'Software' 100; $em2 = 100 * 113 / $p.GetBounds().Height
  $softNew = Make @('Software') $em2 90 563
  "$FontFile Site: "     + (Diff $siteNew $site)
  "$FontFile Shop: "     + (Diff $shopNew ([System.Drawing.Bitmap]::FromFile("$img\shop.png")))
  "$FontFile Software: " + (Diff $softNew ([System.Drawing.Bitmap]::FromFile("$img\software.png")))
  if ($OutDir) { $siteNew.Save("$OutDir\check-site.png"); $softNew.Save("$OutDir\check-software.png") }
}
