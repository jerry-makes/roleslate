$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.DataWriter,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1' } | Select-Object -First 1
function Wait-Result($op, $type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null,@($op))
    $task.Wait()
    return $task.Result
}
function Read-OcrImage($source) {
    $decoder = Wait-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($source)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $max = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
    if (([long]$decoder.PixelWidth * $decoder.PixelHeight) -gt 16000000) { throw 'Image too large' }
    $fmt=[Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8
    $alpha=[Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied
    if ($decoder.PixelWidth -gt $max -or $decoder.PixelHeight -gt $max) {
        $null=[Windows.Graphics.Imaging.BitmapTransform,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
        $transform=New-Object Windows.Graphics.Imaging.BitmapTransform
        $ratio=$max/[Math]::Max($decoder.PixelWidth,$decoder.PixelHeight)
        $transform.ScaledWidth=[uint32][Math]::Max(1,[Math]::Floor($decoder.PixelWidth*$ratio))
        $transform.ScaledHeight=[uint32][Math]::Max(1,[Math]::Floor($decoder.PixelHeight*$ratio))
        $image=Wait-Result ($decoder.GetSoftwareBitmapAsync($fmt,$alpha,$transform,[Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation,[Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    } else { $image=Wait-Result ($decoder.GetSoftwareBitmapAsync($fmt,$alpha)) ([Windows.Graphics.Imaging.SoftwareBitmap]) }
    try {
        $result = Wait-Result ($engine.RecognizeAsync($image)) ([Windows.Media.Ocr.OcrResult])
        return (($result.Lines | ForEach-Object { $_.Text }) -join [Environment]::NewLine)
    } finally { $image.Dispose() }
}
try {
    $langs = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages
    $lang = $langs | Where-Object LanguageTag -like 'zh*' | Select-Object -First 1
    if (!$lang) { $lang = $langs | Select-Object -First 1 }
    if (!$lang) { exit 2 }
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
    if (!$engine) { exit 2 }
    $bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
    $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    $writer = New-Object Windows.Storage.Streams.DataWriter($stream)
    $writer.WriteBytes($bytes)
    $null = Wait-Result ($writer.StoreAsync()) ([uint32])
    $null = $writer.DetachStream()
    $stream.Seek(0)
    if ($pdfMode) {
        $null = [Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
        $null = [Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]
        $doc = Wait-Result ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($stream)) ([Windows.Data.Pdf.PdfDocument])
        $actionTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and !$_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
        for ($i=0; $i -lt [Math]::Min(5,$doc.PageCount); $i++) {
            $page=$doc.GetPage($i)
            $imageStream=New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
            try {
                $options=New-Object Windows.Data.Pdf.PdfPageRenderOptions
                $scale=2000/[Math]::Max($page.Size.Width,$page.Size.Height)
                $options.DestinationWidth=[uint32][Math]::Max(1,$page.Size.Width*$scale)
                $options.DestinationHeight=[uint32][Math]::Max(1,$page.Size.Height*$scale)
                $actionTask.Invoke($null,@($page.RenderToStreamAsync($imageStream,$options))).Wait()
                $imageStream.Seek(0)
                [Console]::WriteLine((Read-OcrImage $imageStream))
            } finally { $imageStream.Dispose(); $page.Dispose() }
        }
    } else { [Console]::Write((Read-OcrImage $stream)) }
} catch { exit 1 }
finally { if($bitmap){$bitmap.Dispose()}; if($writer){$writer.Dispose()}; if($stream){$stream.Dispose()} }
