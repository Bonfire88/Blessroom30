Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
foreach ($size in @(192,512,1024)) {
    $bitmap = [System.Drawing.Bitmap]::new($size,$size)
    $g = [System.Drawing.Graphics]::FromImage($bitmap)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::None
    $g.Clear([System.Drawing.ColorTranslator]::FromHtml('#2c2119'))
    $g.ScaleTransform($size/192.0,$size/192.0)
    $shapes = @(
        @('#b67e41',32,80,128,16),@('#b67e41',48,64,96,16),@('#b67e41',64,48,64,16),@('#b67e41',80,32,32,16),@('#b67e41',48,96,96,64),
        @('#714824',48,80,96,64),@('#714824',64,64,64,16),@('#714824',80,48,32,16),
        @('#3c291b',64,80,64,64),@('#f0bc6c',80,80,32,48),@('#886030',94,80,4,48),@('#886030',80,102,32,4),
        @('#e5d4b0',48,144,96,16),@('#f2e4c6',144,24,8,24),@('#f2e4c6',136,32,24,8)
    )
    foreach ($s in $shapes) {
        $brush=[System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($s[0]))
        $g.FillRectangle($brush,[single]$s[1],[single]$s[2],[single]$s[3],[single]$s[4])
        $brush.Dispose()
    }
    $destination = if ($size -eq 1024) {Join-Path $root 'ios\Ritm\Assets.xcassets\AppIcon.appiconset\icon-1024.png'} else {Join-Path $root "dist\icon-$size.png"}
    $bitmap.Save($destination,[System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $bitmap.Dispose()
}
