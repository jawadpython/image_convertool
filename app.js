/**
 * Image Converter - Convert between all image formats in the browser
 * Supports: PNG, JPEG, WebP, GIF, BMP (input & output)
 */

const SUPPORTED_INPUT = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/x-icon', 'image/svg+xml', 'image/avif'];
const CANVAS_FORMATS = ['image/png', 'image/jpeg', 'image/webp'];

let selectedFiles = [];
let convertedBlobs = [];

// DOM Elements
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const controls = document.getElementById('controls');
const outputFormat = document.getElementById('outputFormat');
const qualityGroup = document.getElementById('qualityGroup');
const quality = document.getElementById('quality');
const qualityValue = document.getElementById('qualityValue');
const scale = document.getElementById('scale');
const convertBtn = document.getElementById('convertBtn');
const previewSection = document.getElementById('previewSection');
const previewGrid = document.getElementById('previewGrid');
const fileCount = document.getElementById('fileCount');
const results = document.getElementById('results');
const resultsGrid = document.getElementById('resultsGrid');
const resultCount = document.getElementById('resultCount');
const downloadAllBtn = document.getElementById('downloadAllBtn');

// Toggle quality slider for lossy formats
function updateQualityVisibility() {
  const format = outputFormat.value;
  qualityGroup.style.display = ['image/jpeg', 'image/webp'].includes(format) ? 'flex' : 'none';
}

outputFormat.addEventListener('change', updateQualityVisibility);
quality.addEventListener('input', () => { qualityValue.textContent = quality.value; });

// Drop zone events
dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('drag-over');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
  if (files.length) handleFiles(files);
});

fileInput.addEventListener('change', (e) => {
  const files = Array.from(e.target.files || []);
  if (files.length) handleFiles(files);
  fileInput.value = '';
});

function handleFiles(files) {
  selectedFiles = files;
  convertedBlobs = [];
  results.style.display = 'none';

  previewGrid.innerHTML = '';
  files.forEach((file, i) => {
    const div = document.createElement('div');
    div.className = 'preview-item';
    const img = document.createElement('img');
    img.src = URL.createObjectURL(file);
    img.alt = file.name;
    img.onload = () => URL.revokeObjectURL(img.src);
    const badge = document.createElement('span');
    badge.className = 'format-badge';
    badge.textContent = getFormatName(file.type);
    div.appendChild(img);
    div.appendChild(badge);
    previewGrid.appendChild(div);
  });

  fileCount.textContent = files.length;
  previewSection.style.display = 'block';
  controls.style.display = 'flex';
  updateQualityVisibility();
}

function getFormatName(mime) {
  const map = {
    'image/png': 'PNG',
    'image/jpeg': 'JPEG',
    'image/jpg': 'JPEG',
    'image/webp': 'WebP',
    'image/gif': 'GIF',
    'image/bmp': 'BMP',
    'image/x-icon': 'ICO',
    'image/svg+xml': 'SVG',
    'image/avif': 'AVIF'
  };
  return map[mime] || 'IMG';
}

function getOutputExtension(mime) {
  const map = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/bmp': 'bmp',
    'image/gif': 'gif'
  };
  return map[mime] || 'png';
}

// Load image to canvas (handles SVG, CORS, etc.)
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to load ${file.name}`));
    };
    img.src = url;
  });
}

// Convert via Canvas (PNG, JPEG, WebP)
function convertViaCanvas(img, format, qualityVal, scaleVal) {
  return new Promise((resolve, reject) => {
    const w = Math.round(img.naturalWidth * scaleVal);
    const h = Math.round(img.naturalHeight * scaleVal);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    const q = format === 'image/png' ? undefined : qualityVal / 100;

    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('Conversion failed')),
      format,
      q
    );
  });
}

// BMP encoder (24-bit uncompressed)
function canvasToBMP(canvas) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const rowSize = Math.floor((w * 3 + 3) / 4) * 4;
  const pixelDataSize = rowSize * h;
  const fileSize = 54 + pixelDataSize;

  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);
  let offset = 0;

  function write16(val) { view.setUint16(offset, val, true); offset += 2; }
  function write32(val) { view.setUint32(offset, val, true); offset += 4; }

  write32(0x4D42);           // BM
  write32(fileSize);
  write32(0);
  write32(54);               // pixel data offset
  write32(40);               // DIB header size
  write32(w);
  write32(h);
  write16(1);                // planes
  write16(24);               // bits per pixel
  write32(0);                // compression
  write32(pixelDataSize);
  write32(2835);             // horizontal resolution
  write32(2835);             // vertical resolution
  write32(0);
  write32(0);

  // Pixel data (BGR, bottom-up)
  const padding = rowSize - w * 3;
  for (let y = h - 1; y >= 0; y--) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      view.setUint8(offset++, data[i + 2]); // B
      view.setUint8(offset++, data[i + 1]); // G
      view.setUint8(offset++, data[i]);     // R
    }
    offset += padding;
  }

  return new Blob([buffer], { type: 'image/bmp' });
}

// Convert to BMP
function convertToBMP(img, scaleVal) {
  const w = Math.round(img.naturalWidth * scaleVal);
  const h = Math.round(img.naturalHeight * scaleVal);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  return Promise.resolve(canvasToBMP(canvas));
}

// Convert to GIF using gif.js (single frame)
function convertToGIF(img, scaleVal) {
  return new Promise((resolve, reject) => {
    if (typeof GIF === 'undefined') {
      reject(new Error('GIF library not loaded'));
      return;
    }
    const w = Math.round(img.naturalWidth * scaleVal);
    const h = Math.round(img.naturalHeight * scaleVal);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    const gif = new GIF({
      workers: 1,
      workerScript: 'https://cdn.jsdelivr.net/npm/gif.js@0.2.0/dist/gif.worker.js',
      width: w,
      height: h,
      quality: 10
    });
    gif.addFrame(ctx, { delay: 500, copy: true });
    gif.on('finished', (blob) => resolve(blob));
    gif.on('error', reject);
    gif.render();
  });
}

// Main convert function
async function convertImage(file, format, qualityVal, scaleVal) {
  const img = await loadImage(file);

  if (CANVAS_FORMATS.includes(format)) {
    return convertViaCanvas(img, format, qualityVal, scaleVal);
  }
  if (format === 'image/bmp') {
    return convertToBMP(img, scaleVal);
  }
  if (format === 'image/gif') {
    return convertToGIF(img, scaleVal);
  }
  return convertViaCanvas(img, 'image/png', 1, scaleVal);
}

// Convert all
convertBtn.addEventListener('click', async () => {
  if (!selectedFiles.length) return;

  const btnText = convertBtn.querySelector('.btn-text');
  const btnLoading = convertBtn.querySelector('.btn-loading');
  convertBtn.disabled = true;
  btnText.style.display = 'none';
  btnLoading.style.display = 'inline-flex';

  const format = outputFormat.value;
  const qualityVal = parseInt(quality.value, 10);
  const scaleVal = parseFloat(scale.value);

  convertedBlobs = [];
  resultsGrid.innerHTML = '';
  results.style.display = 'block';

  let success = 0;
  for (let i = 0; i < selectedFiles.length; i++) {
    try {
      const blob = await convertImage(selectedFiles[i], format, qualityVal, scaleVal);
      convertedBlobs.push({ blob, name: selectedFiles[i].name });
      success++;

      const div = document.createElement('div');
      div.className = 'result-item';
      const img = document.createElement('img');
      img.src = URL.createObjectURL(blob);
      const ext = getOutputExtension(format);
      const baseName = selectedFiles[i].name.replace(/\.[^.]+$/, '');
      const newName = `${baseName}.${ext}`;
      const badge = document.createElement('span');
      badge.className = 'format-badge';
      badge.textContent = ext.toUpperCase();
      const dlBtn = document.createElement('button');
      dlBtn.className = 'download-btn';
      dlBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
      dlBtn.title = 'Download';
      dlBtn.onclick = () => downloadBlob(blob, newName);
      div.appendChild(img);
      div.appendChild(badge);
      div.appendChild(dlBtn);
      resultsGrid.appendChild(div);
    } catch (err) {
      console.error(err);
    }
  }

  resultCount.textContent = success;
  convertBtn.disabled = false;
  btnText.style.display = 'inline';
  btnLoading.style.display = 'none';
});

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Download all as ZIP
downloadAllBtn.addEventListener('click', async () => {
  if (!convertedBlobs.length || typeof JSZip === 'undefined') {
    alert('JSZip not loaded or no files to download.');
    return;
  }
  const zip = new JSZip();
  const ext = getOutputExtension(outputFormat.value);
  convertedBlobs.forEach(({ blob, name }, i) => {
    const base = name.replace(/\.[^.]+$/, '');
    zip.file(`${base}.${ext}`, blob);
  });
  const content = await zip.generateAsync({ type: 'blob' });
  downloadBlob(content, 'converted-images.zip');
});
