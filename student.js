// ============================================================
//  CONFIG — 在这里填入你的 Dify 配置
// ============================================================
const CONFIG = {
  API_KEY: 'app-h8SYGhEF05mv4qA18CNkwsEv',       // 替换为你的 Dify API Key
  API_URL: 'https://api.dify.ai/v1/chat-messages',
  APP_NAME: '启鸣清北领航员',
};

// ============================================================
//  STATE
// ============================================================
let conversationId = null;     // Dify 会话 ID（多轮对话用）
let isStreaming = false;
let history = [];              // { id, title, conversationId }

// ============================================================
//  DOM 引用
// ============================================================
const welcomeScreen   = document.getElementById('welcome-screen');
const messagesScreen  = document.getElementById('messages-screen');
const messagesEl      = document.getElementById('messages');
const textarea        = document.getElementById('input-textarea');
const sendBtn         = document.getElementById('send-btn');
const historyList     = document.getElementById('history-list');
const sidebarEmpty    = document.getElementById('sidebar-empty');

// ============================================================
//  初始化
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  loadHistory();
  renderHistoryList();
  textarea.addEventListener('keydown', onKeyDown);
  textarea.addEventListener('input', autoResize);
  sendBtn.addEventListener('click', handleSend);
});

function autoResize() {
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
}

function onKeyDown(e) {
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    handleSend();
  }
}

// ============================================================
//  快捷按钮
// ============================================================
function sendQuickMessage(text) {
  textarea.value = text;
  autoResize();
  handleSend();
}

// ============================================================
//  新对话
// ============================================================
function startNewChat() {
  conversationId = null;
  messagesEl.innerHTML = '';
  showWelcome();
  textarea.value = '';
  textarea.style.height = 'auto';
  document.querySelectorAll('.history-item').forEach(el => el.classList.remove('active'));
}

// ============================================================
//  发送消息
// ============================================================
async function handleSend() {
  const query = textarea.value.trim();
  if (!query || isStreaming) return;

  // 切换到对话界面
  showMessages();

  // 渲染用户消息
  appendUserMessage(query);
  textarea.value = '';
  textarea.style.height = 'auto';

  // 渲染 AI 思考中
  const aiMsgId = 'ai-' + Date.now();
  appendAIMessage(aiMsgId, '');
  showThinking(aiMsgId);

  isStreaming = true;
  sendBtn.disabled = true;

  try {
    await streamResponse(query, aiMsgId);
  } catch (err) {
    updateAIMessage(aiMsgId, '请求失败，请检查 API Key 或网络连接。\n\n错误：' + err.message);
  } finally {
    isStreaming = false;
    sendBtn.disabled = false;
    hideThinking(aiMsgId);
    finalizeAIMessage(aiMsgId);
  }
}

// ============================================================
//  Dify Streaming API
// ============================================================
async function streamResponse(query, aiMsgId) {
  const res = await fetch(CONFIG.API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + CONFIG.API_KEY,
    },
    body: JSON.stringify({
      query,
      inputs: {},
      response_mode: 'streaming',
      conversation_id: conversationId || '',
      user: 'student-demo-user',
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullAnswer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const jsonStr = line.slice(6).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;

      try {
        const data = JSON.parse(jsonStr);

        if (data.event === 'message') {
          fullAnswer += data.answer || '';
          updateAIMessage(aiMsgId, fullAnswer, true);
          scrollToBottom();
        }

        if (data.event === 'message_end') {
          conversationId = data.conversation_id || conversationId;
          saveToHistory(query, conversationId);
        }

        if (data.event === 'error') {
          throw new Error(data.message || '未知错误');
        }
      } catch (e) {
        // 跳过解析失败的行
      }
    }
  }
}

// ============================================================
//  DOM 操作：消息渲染
// ============================================================
function appendUserMessage(text) {
  const row = document.createElement('div');
  row.className = 'msg-row user';
  row.innerHTML = `
    <div class="msg-avatar user-av">我</div>
    <div class="msg-bubble user">${escapeHtml(text)}</div>
  `;
  messagesEl.appendChild(row);
  scrollToBottom();
}

function appendAIMessage(id, text) {
  const wrapper = document.createElement('div');
  wrapper.id = 'wrapper-' + id;

  const row = document.createElement('div');
  row.className = 'msg-row';
  row.innerHTML = `
    <div class="msg-avatar ai">AI</div>
    <div class="msg-bubble ai" id="${id}">
      <span class="thinking-dots" id="thinking-${id}">
        <span></span><span></span><span></span>
      </span>
    </div>
  `;
  wrapper.appendChild(row);
  messagesEl.appendChild(wrapper);
  scrollToBottom();
}

function showThinking(id) {
  const el = document.getElementById('thinking-' + id);
  if (el) el.style.display = 'inline';
}

function hideThinking(id) {
  const el = document.getElementById('thinking-' + id);
  if (el) el.remove();
}

// 配置 marked：安全渲染，换行宽松
const markedRenderer = new marked.Renderer();
marked.setOptions({ breaks: true, gfm: true });

function renderMarkdown(text) {
  return marked.parse(text || '');
}

function updateAIMessage(id, text, streaming = false) {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = renderMarkdown(text) + (streaming ? '<span class="typing-cursor"></span>' : '');
}

function finalizeAIMessage(id) {
  const el = document.getElementById(id);
  if (!el) return;
  // 移除光标，添加操作按钮
  const cursor = el.querySelector('.typing-cursor');
  if (cursor) cursor.remove();

  const wrapper = document.getElementById('wrapper-' + id);
  if (wrapper) {
    const actions = document.createElement('div');
    actions.className = 'msg-actions';
    actions.innerHTML = `
      <button class="msg-action-btn orange" onclick="regenerate('${id}')">重新生成</button>
      <button class="msg-action-btn" onclick="copyMessage('${id}')">引用</button>
      <button class="msg-action-btn" onclick="feedbackMessage('${id}')">反馈</button>
    `;
    wrapper.appendChild(actions);
  }
}

// ============================================================
//  操作按钮行为
// ============================================================
function regenerate(id) {
  // 找到对应用户消息重新发送（简化：提示用户重新发送）
  alert('提示：请重新输入问题以重新生成回答。（Demo 版本）');
}

function copyMessage(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const text = el.innerText;
  navigator.clipboard.writeText(text).then(() => {
    showToast('已复制到剪贴板');
  }).catch(() => {
    showToast('复制失败，请手动选择文本');
  });
}

function feedbackMessage(id) {
  showToast('感谢反馈！');
}

// ============================================================
//  历史记录
// ============================================================
function saveToHistory(query, convId) {
  const title = query.length > 18 ? query.slice(0, 18) + '…' : query;
  const existing = history.find(h => h.conversationId === convId);
  if (!existing) {
    history.unshift({ id: Date.now(), title, conversationId: convId });
    if (history.length > 20) history.pop();
    localStorage.setItem('qm_history', JSON.stringify(history));
    renderHistoryList();
  }
}

function loadHistory() {
  try {
    history = JSON.parse(localStorage.getItem('qm_history') || '[]');
  } catch { history = []; }
}

function renderHistoryList() {
  historyList.innerHTML = '';
  if (history.length === 0) {
    sidebarEmpty.style.display = 'block';
    return;
  }
  sidebarEmpty.style.display = 'none';
  history.forEach(item => {
    const el = document.createElement('div');
    el.className = 'history-item';
    if (item.conversationId === conversationId) el.classList.add('active');
    el.innerHTML = `
      <span class="history-item-text">${escapeHtml(item.title)}</span>
      <button class="delete-btn" onclick="deleteHistory(event, ${item.id})">×</button>
    `;
    el.addEventListener('click', (e) => {
      if (e.target.classList.contains('delete-btn')) return;
      // 切换到该对话（简化：仅切换 conversationId）
      conversationId = item.conversationId;
      showToast('已切换对话（历史消息不重新加载，Demo 版本）');
      document.querySelectorAll('.history-item').forEach(el => el.classList.remove('active'));
      el.classList.add('active');
    });
    historyList.appendChild(el);
  });
}

function deleteHistory(e, id) {
  e.stopPropagation();
  history = history.filter(h => h.id !== id);
  localStorage.setItem('qm_history', JSON.stringify(history));
  renderHistoryList();
}

// ============================================================
//  界面切换
// ============================================================
function showWelcome() {
  welcomeScreen.style.display = 'flex';
  messagesScreen.classList.remove('active');
}

function showMessages() {
  welcomeScreen.style.display = 'none';
  messagesScreen.classList.add('active');
}

function scrollToBottom() {
  messagesScreen.scrollTop = messagesScreen.scrollHeight;
}

// ============================================================
//  工具函数
// ============================================================
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const toast = document.createElement('div');
  toast.textContent = msg;
  Object.assign(toast.style, {
    position: 'fixed', bottom: '80px', left: '50%',
    transform: 'translateX(-50%)',
    background: 'rgba(26,26,46,0.85)', color: '#fff',
    padding: '8px 20px', borderRadius: '20px',
    fontSize: '13px', zIndex: '9999',
    backdropFilter: 'blur(8px)',
  });
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2200);
}
