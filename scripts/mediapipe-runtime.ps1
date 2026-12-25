# Exact, reviewed inputs for a self-contained Tasks Vision distribution.
function Assert-VisionPackage($Package, $Dependency) {
  $review = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot '../src/mediapipe-distribution.json') | ConvertFrom-Json
  if ($Dependency.version -ne $review.version -or $Dependency.package -ne $review.package -or
      $Package.ArchiveSha256 -ne $review.tarballSha256 -or $Dependency.license -ne 'Apache-2.0') {
    throw 'Review the pinned Tasks Vision release, notices and privacy change before upgrading.'
  }
  $files = @($review.assets)
  if ($files.Count -ne 3 -or @($Dependency.assets).Count -ne $files.Count) {
    throw 'Unexpected Tasks Vision asset set.'
  }
  foreach ($item in $files) {
    $match = @($Dependency.assets | Where-Object { $_.path -ceq $item.path })
    if ($match.Count -ne 1 -or (Get-Sha256FileHex (Join-Path $Package.Root $item.path)) -ne $item.sha256) {
      throw "Unexpected Tasks Vision input: $($item.path)"
    }
  }
  $about = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot '../src/app-info.json') | ConvertFrom-Json
  if (@($about.sources | Where-Object { $_.sha256 -eq $review.tarballSha256 }).Count -ne 1) {
    throw 'Missing reviewed Tasks Vision source in app information.'
  }
  foreach ($name in @('LICENSE','NOTICE')) {
    $doc = $review.documents.$name
    $local = Join-Path (Split-Path -Parent $PSScriptRoot) $doc.file
    if ((Get-Sha256FileHex (Join-Path $Package.Root $name)) -ne $doc.sha256 -or
        (Get-Sha256FileHex $local) -ne $doc.sha256 -or
        @($about.bundled | Where-Object { $_.file -ceq $doc.file }).Count -ne 1) {
      throw "Tasks Vision $name must match the npm release and be included in Help."
    }
  }
  return $review
}

function Get-PrivateVisionModule([byte[]]$Bytes, $Review) {
  # In this release the optional task logger owns the upload timer, endpoint
  # and queue. Remove that block, leaving a factory returning no logger.
  # Match both boundaries and the whole transformed module. Fail on drift.
  $text = [Text.Encoding]::UTF8.GetString($Bytes)
  $start = ',kh=class{constructor(t){this.j=[],this.o=new ph,'
  $end = 'function Rh(t,e,r){return new Ih(t,e,r)}'
  $first = $text.IndexOf($start, [StringComparison]::Ordinal)
  $last = $text.IndexOf($end, [StringComparison]::Ordinal)
  if ($first -lt 0 -or $last -le $first -or
      $text.LastIndexOf($start, [StringComparison]::Ordinal) -ne $first -or
      $text.LastIndexOf($end, [StringComparison]::Ordinal) -ne $last) {
    throw 'MediaPipe privacy transform no longer matches. Review the pinned runtime before building.'
  }
  $notice = "/* Modified by Browser Kitty: removed the Tasks usage logger and source map reference. */`n"
  $text = $notice + $text.Substring(0, $first) + ';function Rh(){return void 0}' + $text.Substring($last + $end.Length)
  if ($text.Contains('odml.pa.googleapis.com') -or $text.Contains('setInterval(')) {
    throw 'Unexpected MediaPipe telemetry code after privacy transform.'
  }
  $result = [Text.Encoding]::UTF8.GetBytes($text)
  $algorithm = [Security.Cryptography.SHA256]::Create()
  try { $digest = [BitConverter]::ToString($algorithm.ComputeHash($result)).Replace('-', '').ToLowerInvariant() }
  finally { $algorithm.Dispose() }
  if ($digest -ne $Review.embeddedModuleSha256) { throw 'Unexpected modified MediaPipe module.' }
  return ,$result
}
