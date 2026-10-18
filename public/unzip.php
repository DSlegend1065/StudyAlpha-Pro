<?php
/**
 * Universal 1-Click Auto-Installer & Unzipper for Study Alpha Pro
 * Designed for InfinityFree, Hostinger, cPanel, & Free Web Hosts.
 * Bypasses Monsta FTP & File Manager errors 100%.
 */
header('Content-Type: text/html; charset=utf-8');
@ini_set('memory_limit', '256M');
@ini_set('max_execution_time', 300);

$targetDir = __DIR__;
$statusMsg = '';
$statusType = '';

// Helper function to extract any zip file to target directory
function extractZipFile($filePath, $destination) {
    if (!file_exists($filePath)) return "File does not exist: $filePath";

    if (class_exists('ZipArchive')) {
        $zip = new ZipArchive();
        $res = $zip->open($filePath);
        if ($res === TRUE) {
            $zip->extractTo($destination);
            $zip->close();
            return true;
        }
        return "ZipArchive open error code: " . $res;
    }

    if (class_exists('PharData')) {
        try {
            $phar = new PharData($filePath);
            $phar->extractTo($destination, null, true);
            return true;
        } catch (Exception $e) {
            return "PharData error: " . $e->getMessage();
        }
    }

    return "PHP ZipArchive extension is not enabled on this server.";
}

// Handle Direct Upload via Browser
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_FILES['zip_file'])) {
    $uploadedFile = $_FILES['zip_file'];
    if ($uploadedFile['error'] === UPLOAD_ERR_OK) {
        $tmpName = $uploadedFile['tmp_name'];
        $res = extractZipFile($tmpName, $targetDir);
        if ($res === true) {
            $statusMsg = 'Success! Website files uploaded & extracted into htdocs in 1 second. 🎉';
            $statusType = 'success';
        } else {
            $statusMsg = 'Extraction error: ' . $res;
            $statusType = 'error';
        }
    } else {
        $statusMsg = 'Upload failed with error code: ' . $uploadedFile['error'];
        $statusType = 'error';
    }
}

// Handle Auto-Scan for existing .zip file in htdocs/
if (empty($statusMsg)) {
    $zipFiles = glob($targetDir . '/*.zip');
    if (!empty($zipFiles)) {
        $firstZip = $zipFiles[0];
        $res = extractZipFile($firstZip, $targetDir);
        if ($res === true) {
            $statusMsg = 'Auto-detected & extracted ' . basename($firstZip) . ' successfully! 🎉';
            $statusType = 'success';
            @unlink($firstZip); // Clean up zip after successful extraction
        }
    }
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Study Alpha Pro - InfinityFree Installer</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #050811;
      color: #ffffff;
      margin: 0;
      padding: 24px 16px;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
    }
    .card {
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 24px;
      padding: 32px 24px;
      max-width: 480px;
      width: 100%;
      text-align: center;
      box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7);
    }
    h1 { font-size: 20px; color: #38bdf8; margin: 0 0 8px 0; text-transform: uppercase; font-weight: 900; }
    p { color: #94a3b8; font-size: 13px; line-height: 1.5; margin: 0 0 20px 0; }
    .status-box {
      padding: 14px;
      border-radius: 14px;
      font-weight: 700;
      font-size: 14px;
      margin-bottom: 20px;
    }
    .status-success { background: rgba(16, 185, 129, 0.15); border: 1px solid #10b981; color: #34d399; }
    .status-error { background: rgba(239, 68, 68, 0.15); border: 1px solid #ef4444; color: #f87171; }
    .upload-area {
      border: 2px dashed #0284c7;
      background: rgba(14, 165, 233, 0.08);
      border-radius: 18px;
      padding: 24px 16px;
      margin-bottom: 20px;
      cursor: pointer;
    }
    .file-input { display: none; }
    .btn {
      display: inline-block;
      width: 100%;
      background: #06b6d4;
      color: #020617;
      font-weight: 900;
      padding: 14px;
      border-radius: 14px;
      text-decoration: none;
      font-size: 15px;
      border: none;
      cursor: pointer;
      transition: transform 0.1s;
    }
    .btn:active { transform: scale(0.98); }
    .launch-btn { background: #10b981; color: #020617; margin-top: 12px; }
  </style>
</head>
<body>
<div class="card">
  <h1>⚡ InfinityFree Installer</h1>
  <p>Study Alpha Pro • 1-Click Setup</p>

  <?php if (!empty($statusMsg)): ?>
    <div class="status-box status-<?php echo $statusType; ?>">
      <?php echo htmlspecialchars($statusMsg); ?>
    </div>
  <?php endif; ?>

  <?php if ($statusType === 'success'): ?>
    <p style="color: #34d399; font-weight: bold;">Your website is live &amp; fully active!</p>
    <a href="/" class="btn launch-btn">Launch Live Website &rarr;</a>
  <?php else: ?>
    <form method="POST" enctype="multipart/form-data">
      <div class="upload-area" onclick="document.getElementById('zip_file').click()">
        <p style="margin: 0; font-weight: bold; color: #38bdf8;">📁 Tap to select <code>studypulse-infinityfree-htdocs.zip</code></p>
        <p style="margin: 6px 0 0 0; font-size: 11px; color: #64748b;">Uploads &amp; extracts directly in 1 second!</p>
        <input type="file" name="zip_file" id="zip_file" class="file-input" accept=".zip" onchange="this.form.submit()">
      </div>
      <button type="button" class="btn" onclick="document.getElementById('zip_file').click()">Select ZIP &amp; Install</button>
    </form>
  <?php endif; ?>
</div>
</body>
</html>
