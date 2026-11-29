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
    document.getElementById('my-avatar').src = currentUser.avatar;

    if (currentUser.role === 'admin') {
        document.getElementById('admin-toggle-btn').classList.remove('hidden');
    }

    renderRoomBar(data.users);
    loadMessages('ALL');
    loadPosts();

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

    socket.on('new_post', (post) => renderPost(post, true));
    socket.on('delete_message', (id) => document.getElementById(`msg-${id}`)?.remove());
    socket.on('delete_post', (id) => document.getElementById(`post-${id}`)?.remove());
    socket.on('reload_all', () => {
        loadMessages(currentTarget);
        loadPosts();
    });
}

// Chuyển Tab Chat / Bảng Tin
function switchTab(tab) {
    document.getElementById('tab-chat-btn').classList.toggle('active', tab === 'chat');
    document.getElementById('tab-feed-btn').classList.toggle('active', tab === 'feed');
    document.getElementById('chat-section').classList.toggle('hidden', tab !== 'chat');
    document.getElementById('feed-section').classList.toggle('hidden', tab !== 'feed');
    if (tab === 'feed') loadPosts();
}

// Đổi Ảnh Đại Diện
async function uploadAvatar() {
    const fileInput = document.getElementById('avatar-input');
    if (!fileInput.files || fileInput.files.length === 0) return;

    const formData = new FormData();
    formData.append('avatar', fileInput.files[0]);

    const res = await fetch('/api/avatar', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
        currentUser.avatar = data.avatar;
        document.getElementById('my-avatar').src = data.avatar;
        loadMessages(currentTarget);
        loadPosts();
    } else {
        alert('Không thể đổi ảnh đại diện!');
    }
    fileInput.value = '';
}

// --- LOGIC CHAT ---
function renderRoomBar(users) {
    const bar = document.getElementById('room-bar');
    let html = `<div class="room-chip active" onclick="switchRoom('ALL', this)">🌐 Phòng Chung</div>`;
    users.forEach(u => {
        if (u.username !== currentUser.username) {
            html += `<div class="room-chip" onclick="switchRoom('${u.username}', this)"><img src="${u.avatar}"> ${u.username}</div>`;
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
    const row = document.createElement('div');
    row.className = `msg-row ${isMine ? 'mine' : ''}`;
    row.id = `msg-${msg.id}`;

    let adminDel = currentUser.role === 'admin' ? `<span class="del-msg" onclick="deleteMessage(${msg.id})">Xóa</span>` : '';
    let imgHtml = msg.image_url ? `<img src="${msg.image_url}" onclick="window.open(this.src)">` : '';
    let avatarSrc = msg.avatar || 'https://flaticon.com';

    row.innerHTML = `
        <img class="msg-avatar" src="${avatarSrc}">
        <div class="msg">
            <div class="msg-sender"><span>${msg.sender}</span> ${adminDel}</div>
            <div>${msg.content || ''}</div>
            ${imgHtml}
        </div>
    `;
    chatBox.appendChild(row);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function showFilePreview() {
    const fileInput = document.getElementById('image-input');
    if (fileInput.files && fileInput.files.length > 0) {
        document.getElementById('file-name').innerText = '📎 Ảnh: ' + fileInput.files[0].name;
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

    if (fileInput.files && fileInput.files.length > 0) {
        const formData = new FormData();
        formData.append('image', fileInput.files[0]); // Đã sửa lỗi files[0]
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json();
        if (data.error) return alert(data.error);
        imageUrl = data.imageUrl;
        clearFile();
    }

    if (!content && !imageUrl) return;
    socket.emit('send_message', { content, imageUrl, receiver: currentTarget });
    input.value = '';
}

// --- LOGIC BẢNG TIN (NEWS FEED) ---
function showPostFilePreview() {
    const fileInput = document.getElementById('post-image-input');
    if (fileInput.files && fileInput.files.length > 0) {
        document.getElementById('post-file-name').innerText = '📎 ' + fileInput.files[0].name;
    }
}

async function createPost() {
    const contentInput = document.getElementById('post-content');
    const fileInput = document.getElementById('post-image-input');
    const content = contentInput.value.trim();
    let imageUrl = null;

    if (fileInput.files && fileInput.files.length > 0) {
        const formData = new FormData();
        formData.append('image', fileInput.files[0]);
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json();
        if (data.error) return alert(data.error);
        imageUrl = data.imageUrl;
        fileInput.value = '';
        document.getElementById('post-file-name').innerText = '';
    }

    if (!content && !imageUrl) return alert('Hãy viết nội dung hoặc chọn ảnh để đăng!');

    await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, imageUrl })
    });
    contentInput.value = '';
}

async function loadPosts() {
    const res = await fetch('/api/posts');
    const posts = await res.json();
    const list = document.getElementById('feed-list');
    list.innerHTML = '';
    posts.forEach(p => renderPost(p, false));
}

function renderPost(post, prepend = false) {
    const list = document.getElementById('feed-list');
    const div = document.createElement('div');
    div.className = 'post-card';
    div.id = `post-${post.id}`;

    let adminDel = currentUser.role === 'admin' ? `<button class="btn-danger" style="padding:4px 8px; font-size:12px;" onclick="deletePost(${post.id})">Xóa bài</button>` : '';
    let imgHtml = post.image_url ? `<img class="post-img" src="${post.image_url}" onclick="window.open(this.src)">` : '';
    let avatarSrc = post.avatar || 'https://flaticon.com';
    let timeStr = new Date(post.timestamp).toLocaleString('vi-VN');

    div.innerHTML = `
        <div class="post-header">
            <div class="post-author">
                <img src="${avatarSrc}">
                <div>
                    <strong>${post.username}</strong>
                    <div class="post-time">${timeStr}</div>
                </div>
            </div>
            ${adminDel}
        </div>
        <div class="post-body">${post.content || ''}</div>
        ${imgHtml}
    `;
    if (prepend) list.prepend(div);
    else list.appendChild(div);
}

async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    location.reload();
}

initApp();
