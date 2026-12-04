param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
# Generate temporary certificates in memory, never install a certificate in Windows.
$certRootKey = [Security.Cryptography.RSA]::Create(2048)
$certServerKey = [Security.Cryptography.RSA]::Create(2048)
$hash = [Security.Cryptography.HashAlgorithmName]::SHA256
$padding = [Security.Cryptography.RSASignaturePadding]::Pkcs1
$issuer = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=SQWB Synthetic Test CA', $certRootKey, $hash, $padding)
$issuer.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true,$false,0,$true))
$issuer.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new([Security.Cryptography.X509Certificates.X509KeyUsageFlags]::KeyCertSign,$true))
$now = [DateTimeOffset]::UtcNow
$root = $issuer.CreateSelfSigned($now.AddDays(-1),$now.AddDays(2))
$request = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=localhost', $certServerKey, $hash, $padding)
$san = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
$san.AddDnsName('localhost')
$request.CertificateExtensions.Add($san.Build())
$serial = [byte[]]::new(16)
[Security.Cryptography.RandomNumberGenerator]::Fill($serial)
$leaf = $request.Create($root,$now.AddHours(-1),$now.AddDays(1),$serial)
try {
 [IO.File]::WriteAllText((Join-Path $Destination 'root.pem'),$root.ExportCertificatePem())
 [IO.File]::WriteAllText((Join-Path $Destination 'server.pem'),$leaf.ExportCertificatePem())
 [IO.File]::WriteAllText((Join-Path $Destination 'server-key.pem'),$certServerKey.ExportPkcs8PrivateKeyPem())
} finally { $leaf.Dispose(); $root.Dispose(); $certServerKey.Dispose(); $certRootKey.Dispose() }
