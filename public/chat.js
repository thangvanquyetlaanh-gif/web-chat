let currentTarget = 'ALL';

function renderRoomBar(users) {
    const bar = document.getElementById('room-bar');
    let html = `<div class="room-chip active" onclick="switchRoom('ALL', this)">🌐 Phòng Chung</div>`;
    users.forEach(u => {
        if (u.username !== currentUser.username) {
            html += `<div class="room-chip" onclick="switchRoom('${u.username}', this)" ondblclick="viewUserProfile('${u.username}')"><img src="${u.avatar || '/default-avatar.svg'}"> ${u.fullname || u.username}</div>`;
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

    let adminTag = msg.role === 'admin' ? `<span class="admin-tag">👑 Admin Tối Thượng</span>` : '';
    let adminDel = currentUser.role === 'admin' ? `<span class="del-msg" onclick="deleteMessage('${msg.id}')">Xóa</span>` : '';
    let imgHtml = msg.image_url ? `<img src="${msg.image_url}" onclick="window.open(this.src)">` : '';
    let avatarSrc = msg.avatar || '/default-avatar.svg';

    row.innerHTML = `
        <img class="msg-avatar" src="${avatarSrc}" onclick="viewUserProfile('${msg.sender}')">
        <div class="msg">
            <div class="msg-sender"><span onclick="viewUserProfile('${msg.sender}')">${msg.sender} ${adminTag}</span> ${adminDel}</div>
            <div>${msg.content || ''}</div>
            ${imgHtml}
        </div>
    `;
    chatBox.appendChild(row);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function showFilePreview() {
    const fileInput = document.getElementById('image-input');
    if (fileInput.files && fileInput.files) {
        document.getElementById('file-name').innerText = '📎 Ảnh: ' + fileInput.files.name;
        document.getElementById('preview-bar').classList.remove('hidden');
    }
}

function clearFile() { document.getElementById('image-input').value = ''; document.getElementById('preview-bar').classList.add('hidden'); }

async function sendMessage() {
    const input = document.getElementById('msg-input');
    const fileInput = document.getElementById('image-input');
    const content = input.value.trim();
    let imageUrl = null;

    if (fileInput.files && fileInput.files) {
        const formData = new FormData();
        formData.append('image', fileInput.files);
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
