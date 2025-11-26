// script.js - Implementação das operações solicitadas
const fileInput = document.getElementById('file');
const processBtn = document.getElementById('process');
const originalImg = document.getElementById('original-img');
const originalInfo = document.getElementById('original-info');
const outputs = document.getElementById('outputs');
const histograms = document.getElementById('histograms');
const statsPre = document.getElementById('stats');
const downloadZipBtn = document.getElementById('download-zip');

let currentFile = null;
let generatedFiles = []; // {name, blob}

fileInput.addEventListener('change', e => {
  const f = e.target.files[0];
  if(!f) return;
  currentFile = f;
  const url = URL.createObjectURL(f);
  originalImg.src = url;
  originalImg.onload = () => {
    originalInfo.textContent = `${originalImg.naturalWidth} × ${originalImg.naturalHeight} — ${f.type || 'unknown'} — ${(f.size/1024).toFixed(1)} KB`;
    processBtn.disabled = false;
  };
});

processBtn.addEventListener('click', async () => {
  if(!currentFile) return;
  outputs.innerHTML = '';
  histograms.innerHTML = '';
  statsPre.textContent = 'Processando...';
  generatedFiles = [];

  const img = await loadImageFromFile(currentFile);
  const w = img.naturalWidth, h = img.naturalHeight;

  // Show reductions: 75%, 50%, 25%
  const reductions = [0.75, 0.5, 0.25];
  for(const r of reductions) {
    const cw = Math.max(1, Math.round(w * r));
    const ch = Math.max(1, Math.round(h * r));
    const c = makeCanvas(cw, ch);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, cw, ch);
    const name = `reduction_${Math.round(r*100)}.png`;
    const blob = await canvasToBlob(c, 'image/png');
    addOutputImage(`Redução ${Math.round(r*100)}% — ${cw}×${ch}`, c.toDataURL(), name, blob);
  }

  // Convert to WEBP — compare sizes
  const canvasFull = makeCanvas(w, h);
  canvasFull.getContext('2d').drawImage(img,0,0);
  const webpBlob = await canvasToBlob(canvasFull, 'image/webp', 0.92);
  const originalSize = currentFile.size;
  const webpSize = webpBlob.size;
  const infoNode = document.createElement('div');
  infoNode.className = 'small';
  infoNode.innerHTML = `<strong>Conversão para WEBP</strong><br>Original: ${(originalSize/1024).toFixed(1)} KB — WEBP: ${(webpSize/1024).toFixed(1)} KB`;
  outputs.appendChild(infoNode);
  generatedFiles.push({name:`converted.webp`, blob:webpBlob});

  // Espelhamento vertical (flip horizontal appearance? PDF says espelhamento vertical — mirror vertically)
  // We'll interpret "espelhamento vertical" as flipping vertically (top-bottom).
  const flipCanvas = makeCanvas(w,h);
  const fctx = flipCanvas.getContext('2d');
  fctx.translate(0,h);
  fctx.scale(1,-1);
  fctx.drawImage(img,0,0);
  const flipBlob = await canvasToBlob(flipCanvas,'image/png');
  addOutputImage('Espelhamento vertical (top-bottom)', flipCanvas.toDataURL(), 'mirror_vertical.png', flipBlob);

  // Grayscale
  const grayCanvas = makeCanvas(w,h);
  const gctx = grayCanvas.getContext('2d');
  gctx.drawImage(img,0,0);
  const gdata = gctx.getImageData(0,0,w,h);
  for(let i=0;i<gdata.data.length;i+=4){
    const r = gdata.data[i], g = gdata.data[i+1], b = gdata.data[i+2];
    const lum = Math.round(0.2126*r + 0.7152*g + 0.0722*b);
    gdata.data[i]=gdata.data[i+1]=gdata.data[i+2]=lum;
  }
  gctx.putImageData(gdata,0,0);
  const grayBlob = await canvasToBlob(grayCanvas,'image/png');
  addOutputImage('Tons de cinza', grayCanvas.toDataURL(), 'grayscale.png', grayBlob);

  // Histogram and statistics
  const imgData = canvasFull.getContext('2d').getImageData(0,0,w,h);
  const {histR, histG, histB, stats} = computeHistogramAndStats(imgData);
  drawHistogram('R', histR);
  drawHistogram('G', histG);
  drawHistogram('B', histB);
  statsPre.textContent = formatStatsText(stats, w, h, imgData.data.byteLength);

  // Image structure info
  const structNode = document.createElement('div');
  structNode.className = 'small';
  const bitsPerChannel = 8; // ImageData gives 0-255 values -> 8 bits per channel
  const channels = 4; // RGBA in ImageData
  structNode.innerHTML = `<strong>Estrutura da imagem</strong><br>
    Profundidade: ${bitsPerChannel*channels} bits por pixel (${bitsPerChannel} bits por canal)<br>
    Canais: ${channels} (RGBA)<br>
    Dimensões: ${w} × ${h}<br>
    Tamanho em memória (ImageData bytes): ${imgData.data.byteLength} bytes`;
  outputs.appendChild(structNode);

  // Save some generated files info for zip download
  // Also include JSON report summarizing results
  const report = {
    original: {name: currentFile.name, type: currentFile.type, size: currentFile.size, width:w, height:h},
    reductions: reductions.map(r=>({percent:Math.round(r*100), width:Math.round(w*r), height:Math.round(h*r)})),
    webp: {size:webpSize},
    mirror: {name:'mirror_vertical.png'},
    grayscale: {name:'grayscale.png'},
    stats: stats,
    structure: {bitsPerChannel:bitsPerChannel, channels:channels, width:w, height:h, imageDataBytes:imgData.data.byteLength}
  };

  generatedFiles.push({name:'report.json', blob:new Blob([JSON.stringify(report,null,2)], {type:'application/json'})});

  downloadZipBtn.disabled = false;
  alert('Processamento concluído — use "Baixar ZIP resultados" para obter os arquivos gerados.');
});

// helper functions
function makeCanvas(w,h){
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function loadImageFromFile(file){
  return new Promise((res,rej)=>{
    const img = new Image();
    img.onload = ()=>res(img);
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}
function canvasToBlob(canvas, type='image/png', quality=0.92){
  return new Promise(resolve=>{
    canvas.toBlob(blob=>resolve(blob), type, quality);
  });
}
function addOutputImage(title, dataUrl, filename, blob){
  const div = document.createElement('div');
  div.style.marginBottom = '10px';
  div.innerHTML = `<strong>${title}</strong><br>`;
  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = title;
  img.style.maxWidth='220px';
  div.appendChild(img);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.className='download';
  a.textContent = 'Baixar';
  div.appendChild(a);
  outputs.appendChild(div);
  if(blob) generatedFiles.push({name:filename, blob:blob});
}

function computeHistogramAndStats(imageData){
  const w = imageData.width, h = imageData.height;
  const len = imageData.data.length;
  const histR = new Array(256).fill(0);
  const histG = new Array(256).fill(0);
  const histB = new Array(256).fill(0);
  const valsR = [], valsG = [], valsB = [];
  for(let i=0;i<len;i+=4){
    const r=imageData.data[i], g=imageData.data[i+1], b=imageData.data[i+2];
    histR[r]++; histG[g]++; histB[b]++;
    valsR.push(r); valsG.push(g); valsB.push(b);
  }
  const stats = {
    R: computeStatsFromArray(valsR),
    G: computeStatsFromArray(valsG),
    B: computeStatsFromArray(valsB)
  };
  return {histR, histG, histB, stats};
}
function computeStatsFromArray(arr){
  const n = arr.length;
  if(n===0) return {};
  arr.sort((a,b)=>a-b);
  const min = arr[0], max = arr[n-1];
  const sum = arr.reduce((s,v)=>s+v,0);
  const mean = sum / n;
  const median = (n%2===1) ? arr[(n-1)/2] : (arr[n/2 -1] + arr[n/2]) /2;
  const variance = arr.reduce((s,v)=>s+Math.pow(v-mean,2),0)/n;
  const std = Math.sqrt(variance);
  return {min, max, mean, median, std};
}
function drawHistogram(channel, hist){
  const canvas = makeCanvas(256,100);
  const ctx = canvas.getContext('2d');
  // find max
  const maxv = Math.max(...hist);
  for(let i=0;i<256;i++){
    const h = Math.round((hist[i]/maxv) * canvas.height);
    ctx.fillRect(i, canvas.height - h, 1, h);
  }
  const wrapper = document.createElement('div');
  wrapper.style.marginBottom='8px';
  const title = document.createElement('div');
  title.className='small';
  title.textContent = `Histograma ${channel}`;
  wrapper.appendChild(title);
  wrapper.appendChild(canvas);
  histograms.appendChild(wrapper);
}

function formatStatsText(stats, w, h, imageDataBytes){
  return JSON.stringify({stats, width:w, height:h, imageDataBytes:imageDataBytes}, null, 2);
}

// ZIP creation in browser when user clicks download ZIP
downloadZipBtn.addEventListener('click', async () => {
  if(generatedFiles.length===0){
    alert('Nenhum arquivo gerado ainda.');
    return;
  }
  // create zip via JS using JSZip if available; otherwise use simple approach to create a Blob with multiple files is complex.
  // We'll fallback to requesting each generated file as blob and uploading to server isn't possible here.
  // Instead we'll create a single downloadable ZIP using a minimal JS implementation (not full-featured).
  // To keep this simple and reliable, we'll create a .tar archive (not compressed) in-browser.
  const tarBlob = await makeTar(generatedFiles);
  const url = URL.createObjectURL(tarBlob);
  const a = document.createElement('a');
  a.href = url; a.download = 'results.tar';
  a.click();
});

// Minimal TAR creator (ustar) — creates an uncompressed tar archive in browser
async function makeTar(files){
  // files: [{name, blob}]
  function pad(num, len){ return (num+'').padStart(len,' ');}
  function encodeStringToUint8Array(str, len){
    const encoder = new TextEncoder();
    const bytes = encoder.encode(str);
    const arr = new Uint8Array(len);
    arr.set(bytes.slice(0,len));
    return arr;
  }
  const chunks = [];
  for(const f of files){
    const content = await f.blob.arrayBuffer();
    const name = f.name;
    const header = new Uint8Array(512);
    header.set(encodeStringToUint8Array(name,100),0);
    header.set(encodeStringToUint8Array('100644',8),100);
    header.set(encodeStringToUint8Array('0',8),108); // uid
    header.set(encodeStringToUint8Array('0',8),116); // gid
    header.set(encodeStringToUint8Array(String(content.byteLength),12),124);
    header.set(encodeStringToUint8Array(String(Math.floor(Date.now()/1000)),12),136);
    header.set(encodeStringToUint8Array('0',8),148); // checksum placeholder
    header.set(encodeStringToUint8Array('ustar',6),257);
    // compute checksum: treat checksum field as spaces
    for(let i=148;i<156;i++) header[i]=32;
    let sum=0;
    for(const b of header) sum += b;
    const oct = pad(sum.toString(8),6);
    header.set(encodeStringToUint8Array(oct + '\0 ' ,8),148);
    chunks.push(header.buffer);
    chunks.push(content);
    // pad file to 512
    const mod = content.byteLength % 512;
    if(mod !==0){
      const padArr = new Uint8Array(512 - mod);
      chunks.push(padArr.buffer);
    }
  }
  // two 512-byte blocks of zeros at end
  chunks.push(new Uint8Array(512).buffer);
  chunks.push(new Uint8Array(512).buffer);
  return new Blob(chunks, {type:'application/x-tar'});
}
