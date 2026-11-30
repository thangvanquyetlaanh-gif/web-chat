let isLogin = true;
let currentUser = null;
let socket = null;

function toggleAuth() {
    isLogin = !isLogin;
    document.getElementById('auth-title').innerText = isLogin ? 'Đăng Nhập Hệ Thống' : 'Đăng Ký Tài Khoản';
    document.getElementById('auth-btn').innerText = isLogin ? 'Đăng Nhập' : 'Đăng Ký';
    document.getElementById('toggle-link').innerText = isLogin ? 'Chưa có tài khoản? Đăng ký ngay' : 'Đã có tài khoản? Đăng nhập';
    document.getElementById('register-extra').classList.toggle('hidden', isLogin);
}

async function handleAuth() {
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value.trim();
    if (!username || !password) return alert('Vui lòng nhập tài khoản và mật khẩu!');

    const payload = { username, password };
    if (!isLogin) {
        payload.fullname = document.getElementById('reg-fullname').value.trim();
        payload.gender = document.getElementById('reg-gender').value;
        payload.phone = document.getElementById('reg-phone').value.trim();
        payload.birthday = document.getElementById('reg-birthday').value;
        payload.hide_birthday = document.getElementById('reg-hide-bday').checked;
    }

    const res = await fetch(isLogin ? '/api/login' : '/api/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.error) return alert(data.error);

    if (!isLogin) { alert('Đăng ký thành công! Mời bạn đăng nhập.'); toggleAuth(); }
    else initApp();
}

async function initApp() {
    const res = await fetch('/api/init');
    if (!res.ok) return;
    const data = await res.json();
    currentUser = data.user;

    document.getElementById('auth-box').classList.add('hidden');
    document.getElementById('main-box').classList.remove('hidden');
    document.getElementById('current-user').innerText = currentUser.fullname || currentUser.username;
    document.getElementById('my-avatar').src = currentUser.avatar;
    document.getElementById('edit-avatar-preview').src = currentUser.avatar;
    document.getElementById('edit-fullname').value = currentUser.fullname || '';
    document.getElementById('edit-gender').value = currentUser.gender || 'Khác';
    document.getElementById('edit-phone').value = currentUser.phone || '';
    document.getElementById('edit-birthday').value = currentUser.birthday || '';
    document.getElementById('edit-hide-bday').checked = !!currentUser.hide_birthday;
    document.getElementById('edit-bio').value = currentUser.bio || '';

    const pRes = await fetch(`/api/profile/${currentUser.username}`);
    if (pRes.ok) {
        const pData = await pRes.json();
        document.getElementById('my-badge').innerText = pData.badge;
    }

    if (currentUser.role === 'admin') document.getElementById('admin-toggle-btn').classList.remove('hidden');

    renderRoomBar(data.users);
    loadMessages('ALL');
    loadPosts();

    socket = io();
    socket.on('new_message', (msg) => {
        const isPublic = msg.receiver === 'ALL' && currentTarget === 'ALL';
        const isPrivate = (msg.sender === currentTarget && msg.receiver === currentUser.username) || (msg.sender === currentUser.username && msg.receiver === currentTarget);
        if (isPublic || isPrivate) renderMessage(msg);
        else if (msg.receiver === currentUser.username) alert(`Tin nhắn riêng mới từ ${msg.sender}!`);
    });
    socket.on('force_logout', (reason) => {
        alert(reason);
        location.reload();
    });
    socket.on('delete_message', (id) => document.getElementById(`msg-${id}`)?.remove());
    socket.on('reload_feed', () => loadPosts());
    socket.on('reload_all', () => { loadMessages(currentTarget); loadPosts(); });
}

function switchTab(tab) {
    ['chat', 'feed', 'game', 'profile'].forEach(t => {
        document.getElementById(`tab-${t}-btn`).classList.toggle('active', t === tab);
        document.getElementById(`${t}-section`).classList.toggle('hidden', t !== tab);
    });
    if (tab === 'feed') loadPosts();
    if (tab === 'game') loadLeaderboard();
}
async function saveProfile() {
    const fullname = document.getElementById('edit-fullname').value.trim();
    const gender = document.getElementById('edit-gender').value;
    const phone = document.getElementById('edit-phone').value.trim();
    const birthday = document.getElementById('edit-birthday').value;
    const hide_birthday = document.getElementById('edit-hide-bday').checked;
    const bio = document.getElementById('edit-bio').value.trim();
    await fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fullname, gender, phone, birthday, hide_birthday, bio }) });
    document.getElementById('current-user').innerText = fullname || currentUser.username;
    alert('Đã lưu thông tin cá nhân!');
}

async function uploadAvatar() {
    const fileInput = document.getElementById('avatar-input');
    if (!fileInput.files || !fileInput.files[0]) return;
    const formData = new FormData();
    formData.append('avatar', fileInput.files[0]);
    const res = await fetch('/api/avatar', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
        currentUser.avatar = data.avatar;
        document.getElementById('my-avatar').src = data.avatar;
        document.getElementById('edit-avatar-preview').src = data.avatar;
        alert('Đã đổi ảnh đại diện!');
    } else alert(data.error || 'Lỗi tải ảnh');
    fileInput.value = '';
}

async function viewUserProfile(username) {
    const res = await fetch(`/api/profile/${username}`);
    if (!res.ok) return;
    const u = await res.json();
    document.getElementById('modal-avatar').src = u.avatar;
    document.getElementById('modal-fullname').innerText = u.fullname || u.username;
    document.getElementById('modal-badge').innerText = u.badge;
    document.getElementById('modal-username').innerText = `@${u.username}`;
    document.getElementById('modal-gender').innerText = u.gender || 'Khác';
    document.getElementById('modal-phone').innerText = u.phone || 'Chưa cập nhật';
    document.getElementById('modal-birthday').innerText = u.birthday;
    document.getElementById('modal-bio').innerText = u.bio || 'Chưa có giới thiệu';

    const chatBtn = document.getElementById('modal-chat-btn');
    chatBtn.classList.toggle('hidden', u.username === currentUser.username);
    chatBtn.onclick = () => { closeUserModal(); switchTab('chat'); currentTarget = u.username; loadMessages(u.username); };
    document.getElementById('user-modal').classList.remove('hidden');
}

function closeUserModal() { document.getElementById('user-modal').classList.add('hidden'); }
async function logout() { await fetch('/api/logout', { method: 'POST' }); location.reload(); }
initApp();
async function changeMyPassword() {
    const oldPassword = document.getElementById('old-pass').value.trim();
    const newPassword = document.getElementById('new-pass').value.trim();
    if (!oldPassword || !newPassword) return alert('Vui lòng nhập đầy đủ mật khẩu cũ và mới!');
    const res = await fetch('/api/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPassword, newPassword })
    });
    const data = await res.json();
    if (data.error) return alert(data.error);
    alert('Đổi mật khẩu thành công!');
    document.getElementById('old-pass').value = '';
    document.getElementById('new-pass').value = '';
}
const PENGUIN_AVATAR = 'https://flaticon.com';

async function changeMyPassword() {
    const oldPassword = document.getElementById('old-pass').value.trim();
    const newPassword = document.getElementById('new-pass').value.trim();
    const confirmPassword = document.getElementById('confirm-pass').value.trim();

    if (!oldPassword || !newPassword) return alert('Vui lòng nhập đầy đủ mật khẩu cũ và mới!');
    if (newPassword !== confirmPassword) return alert('Mật khẩu mới nhập lại không khớp!');
    if (newPassword.length < 4) return alert('Mật khẩu mới phải có ít nhất 4 ký tự!');

    const res = await fetch('/api/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPassword, newPassword })
    });
    const data = await res.json();
    if (data.error) return alert(data.error);

    alert('✅ Đổi mật khẩu thành công!');
    document.getElementById('old-pass').value = '';
    document.getElementById('new-pass').value = '';
    document.getElementById('confirm-pass').value = '';
}