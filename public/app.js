let isLogin = true;
let currentUser = null;
let currentTarget = 'ALL';
let socket = null;

function toggleAuth() {
    isLogin = !isLogin;
    document.getElementById('auth-title').innerText = isLogin ? 'Đăng Nhập Hệ Thống' : 'Đăng Ký Tài Khoản';
    document.getElementById('auth-btn').innerText = isLogin ? 'Đăng Nhập' : 'Đăng Ký';
    document.getElementById('toggle-link').innerText = isLogin ? 'Chưa có tài khoản? Đăng ký ngay' : 'Đã có tài khoản? Đăng nhập';
}

async function handleAuth() {
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value.trim();
    if (!username || !password) return alert('Vui lòng nhập đầy đủ!');

    const res = await fetch(isLogin ? '/api/login' : '/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (data.error) return alert(data.error);

    if (!isLogin) {
        alert('Đăng ký thành công! Mời bạn đăng nhập.');
        toggleAuth();
    } else {
        initApp();
    }
}

async function initApp() {
    const res = await fetch('/api/init');
    if (!res.ok) return;
    const data = await res.json();
    currentUser = data.user;

    document.getElementById('auth-box').classList.add('hidden');
    document.getElementById('main-box').classList.remove('hidden');
    document.getElementById('current-user').innerText = currentUser.username;

    if (currentUser.role === 'admin') {
        document.getElementById('admin-toggle-btn').classList.remove('hidden');
    }

    renderRoomBar(data.users);
    loadMessages('ALL');

    socket = io();
    socket.on('new_message', (msg) => {
        const isPublic = msg.receiver === 'ALL' && currentTarget === 'ALL';
        const isPrivate = (msg.sender === currentTarget && msg.receiver === currentUser.username) ||
                          (msg.sender === currentUser.username && msg.receiver === currentTarget);
        if (isPublic || isPrivate) {
            renderMessage(msg);
        } else if (msg.receiver === currentUser.username) {
            alert(`Tin nhắn riêng mới từ ${msg.sender}!`);
        }
    });

    socket.on('delete_message', (id) => {
        const el = document.getElementById(`msg-${id}`);
        if (el) el.remove();
    });

    socket.on('reload_chat', () => loadMessages(currentTarget));
}

function renderRoomBar(users) {
    const bar = document.getElementById('room-bar');
    let html = `<div class="room-chip active" onclick="switchRoom('ALL', this)">🌐 Phòng Chung</div>`;
    users.forEach(u => {
        if (u.username !== currentUser.username) {
            html += `<div class="room-chip" onclick="switchRoom('${u.username}', this)">💬 ${u.username}</div>`;
        }
    });
    bar.innerHTML = html;
}

function switchRoom(target, el) {
    currentTarget = target;
    document.querySelectorAll('.room-chip').forEach(c => c.classList.remove('active'));
    el.classList.add('active');
    loadMessages(target);
}

async function loadMessages(target) {
    const res = await fetch(`/api/messages/${target}`);
    const messages = await res.json();
    const chatBox = document.getElementById('chat-box');
    chatBox.innerHTML = '';
    messages.forEach(renderMessage);
}

function renderMessage(msg) {
    const chatBox = document.getElementById('chat-box');
    const isMine = msg.sender === currentUser.username;
    const div = document.createElement('div');
    div.className = `msg ${isMine ? 'mine' : ''}`;
    div.id = `msg-${msg.id}`;

    let adminDel = currentUser.role === 'admin' ? `<span class="del-msg" onclick="deleteMessage(${msg.id})">Xóa</span>` : '';
    let imgHtml = msg.image_url ? `<img src="${msg.image_url}" onclick="window.open(this.src)">` : '';

    div.innerHTML = `
        <div class="msg-sender"><span>${msg.sender}</span> ${adminDel}</div>
        <div>${msg.content || ''}</div>
        ${imgHtml}
    `;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function showFilePreview() {
    const fileInput = document.getElementById('image-input');
    if (fileInput.files.length > 0) {
        document.getElementById('file-name').innerText = '📎 Đã chọn: ' + fileInput.files.name;
        document.getElementById('preview-bar').classList.remove('hidden');
    }
}

function clearFile() {
    document.getElementById('image-input').value = '';
    document.getElementById('preview-bar').classList.add('hidden');
}

async function sendMessage() {
    const input = document.getElementById('msg-input');
    const fileInput = document.getElementById('image-input');
    const content = input.value.trim();
    let imageUrl = null;

    if (fileInput.files.length > 0) {
        const formData = new FormData();
        formData.append('image', fileInput.files);
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json();
        imageUrl = data.imageUrl;
        clearFile();
    }

    if (!content && !imageUrl) return;
    socket.emit('send_message', { content, imageUrl, receiver: currentTarget });
    input.value = '';
}

async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    location.reload();
}

initApp();
