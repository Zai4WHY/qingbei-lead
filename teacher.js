// ============================================================
//  CONFIG — 填入你的配置
// ============================================================
const CONFIG = {
  API_KEY:    'app-h8SYGhEF05mv4qA18CNkwsEv',                    // 替换为你的 Dify API Key
  DATASET_ID: 'b28b9192-69fd-4d6f-a806-67466e9adbf9',                      // 替换为你的知识库 Dataset ID
  BASE_URL:   'https://api.dify.ai/v1',
  PASSWORD:   'qiming2024',                                 // 演示密码，可自行修改
};

// ============================================================
//  密码验证
// ============================================================
function tryUnlock() {
  const input = document.getElementById('pwd-input');
  const errEl = document.getElementById('pwd-error');
  const val = input.value.trim();

  if (val === CONFIG.PASSWORD) {
    document.getElementById('lock-screen').style.display = 'none';
    document.getElementById('main-page').classList.add('visible');
    loadDocuments();
  } else {
    input.classList.add('error');
    errEl.textContent = '密码错误，请重试';
    setTimeout(() => input.classList.remove('error'), 400);
    input.value = '';
    input.focus();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('pwd-input');
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') tryUnlock();
    document.getElementById('pwd-error').textContent = '';
  });
  input.focus();

  // 拖拽上传
  const zone = document.getElementById('upload-zone');
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('dragover'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('dragover');
    handleFiles(e.dataTransfer.files);
  });
  zone.addEventListener('click', () => document.getElementById('file-input').click());
  document.getElementById('file-input').addEventListener('change', (e) => handleFiles(e.target.files));
});

// ============================================================
//  加载知识库文档列表
// ============================================================
async function loadDocuments() {
  const listEl = document.getElementById('doc-list-body');
  listEl.innerHTML = `<div class="doc-list-empty">加载中…</div>`;

  try {
    const res = await fetch(
      `${CONFIG.BASE_URL}/datasets/${CONFIG.DATASET_ID}/documents?page=1&limit=50`,
      { headers: { Authorization: 'Bearer ' + CONFIG.API_KEY } }
    );
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const docs = data.data || [];

    // 更新统计
    const readyCount = docs.filter(d => d.indexing_status === 'completed').length;
    document.getElementById('stat-total').textContent = docs.length;
    document.getElementById('stat-ready').textContent = readyCount;
    document.getElementById('stat-processing').textContent = docs.length - readyCount;

    renderDocList(docs);
  } catch (err) {
    listEl.innerHTML = `<div class="doc-list-empty" style="color:#ef4444">
      加载失败：${err.message}<br>
      <small style="color:#9ca3af">请检查 API Key 和 Dataset ID 是否正确</small>
    </div>`;
  }
}

function renderDocList(docs) {
  const listEl = document.getElementById('doc-list-body');
  if (docs.length === 0) {
    listEl.innerHTML = `<div class="doc-list-empty">暂无文档，请上传课程资料</div>`;
    return;
  }
  listEl.innerHTML = docs.map(doc => {
    const icon = getFileIcon(doc.name);
    const status = getStatusBadge(doc.indexing_status);
    const size = doc.word_count ? `${doc.word_count.toLocaleString()} 词` : '—';
    const date = doc.created_at
      ? new Date(doc.created_at * 1000).toLocaleDateString('zh-CN')
      : '—';
    return `
      <div class="doc-item">
        <div class="doc-name">
          <span>${icon}</span>
          <span class="doc-name-text" title="${escapeHtml(doc.name)}">${escapeHtml(doc.name)}</span>
        </div>
        <div class="doc-size">${size}</div>
        <div>${status}</div>
        <div class="doc-actions">
          <button class="action-btn" onclick="deleteDoc('${doc.id}', '${escapeHtml(doc.name)}')">删除</button>
        </div>
      </div>
    `;
  }).join('');
}

function getFileIcon(name) {
  const ext = (name || '').split('.').pop().toLowerCase();
  const map = { pdf: '📄', doc: '📝', docx: '📝', ppt: '📊', pptx: '📊', txt: '📃', md: '📃' };
  return map[ext] || '📁';
}

function getStatusBadge(status) {
  const map = {
    completed:  `<span class="doc-status-badge badge-ready">✓ 已就绪</span>`,
    indexing:   `<span class="doc-status-badge badge-processing">⟳ 处理中</span>`,
    waiting:    `<span class="doc-status-badge badge-processing">⏳ 等待中</span>`,
    splitting:  `<span class="doc-status-badge badge-processing">✂ 分段中</span>`,
    error:      `<span class="doc-status-badge badge-error">✕ 错误</span>`,
  };
  return map[status] || `<span class="doc-status-badge badge-processing">${status}</span>`;
}

// ============================================================
//  文件上传
// ============================================================
function handleFiles(files) {
  const allowed = ['pdf','doc','docx','ppt','pptx','txt','md','xlsx','csv'];
  Array.from(files).forEach(file => {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!allowed.includes(ext)) {
      showToast(`不支持的格式：${file.name}`);
      return;
    }
    uploadFile(file);
  });
}

async function uploadFile(file) {
  const itemId = 'upload-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  addUploadItem(itemId, file);

  const formData = new FormData();
  formData.append('file', file);
  formData.append('data', JSON.stringify({
    indexing_technique: 'high_quality',
    process_rule: { mode: 'automatic' },
  }));

  try {
    setUploadStatus(itemId, 'uploading', 60);

    const res = await fetch(
      `${CONFIG.BASE_URL}/datasets/${CONFIG.DATASET_ID}/document/create_by_file`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + CONFIG.API_KEY },
        body: formData,
      }
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'HTTP ' + res.status);
    }

    setUploadStatus(itemId, 'done', 100);
    showToast(`「${file.name}」上传成功，正在建立索引`);
    setTimeout(() => loadDocuments(), 2000);
  } catch (err) {
    setUploadStatus(itemId, 'error', 0);
    showToast(`上传失败：${err.message}`);
  }
}

function addUploadItem(id, file) {
  const queue = document.getElementById('upload-queue');
  const icon = getFileIcon(file.name);
  const size = (file.size / 1024).toFixed(1) + ' KB';
  const el = document.createElement('div');
  el.id = id;
  el.className = 'upload-item';
  el.innerHTML = `
    <div class="upload-item-icon icon-default">${icon}</div>
    <div class="upload-item-info">
      <div class="upload-item-name">${escapeHtml(file.name)}</div>
      <div class="upload-item-size">${size}</div>
      <div class="progress-bar-wrap">
        <div class="progress-bar" id="bar-${id}" style="width:0%"></div>
      </div>
    </div>
    <div class="upload-status status-uploading" id="status-${id}">准备中</div>
  `;
  queue.appendChild(el);
  queue.style.display = 'flex';
}

function setUploadStatus(id, state, progress) {
  const bar = document.getElementById('bar-' + id);
  const statusEl = document.getElementById('status-' + id);
  if (bar) bar.style.width = progress + '%';
  if (statusEl) {
    if (state === 'uploading') {
      statusEl.className = 'upload-status status-uploading';
      statusEl.textContent = '上传中…';
    } else if (state === 'done') {
      statusEl.className = 'upload-status status-done';
      statusEl.textContent = '✓ 完成';
      if (bar) bar.style.background = '#2ECC8A';
    } else if (state === 'error') {
      statusEl.className = 'upload-status status-error';
      statusEl.textContent = '✕ 失败';
      if (bar) bar.style.background = '#FF4D4F';
    }
  }
}

// ============================================================
//  删除文档
// ============================================================
async function deleteDoc(docId, docName) {
  if (!confirm(`确认删除「${docName}」？\n此操作不可恢复。`)) return;

  try {
    const res = await fetch(
      `${CONFIG.BASE_URL}/datasets/${CONFIG.DATASET_ID}/documents/${docId}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + CONFIG.API_KEY },
      }
    );
    if (!res.ok) throw new Error('HTTP ' + res.status);
    showToast(`「${docName}」已删除`);
    loadDocuments();
  } catch (err) {
    showToast(`删除失败：${err.message}`);
  }
}

// ============================================================
//  工具函数
// ============================================================
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}
