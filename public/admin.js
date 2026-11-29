function toggleAdminPanel() {
    const panel = document.getElementById('admin-panel');
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) loadUsers();
}

async function loadUsers() {
    const res = await fetch('/api/admin/users');
    const users = await res.json();
    document.getElementById('user-list').innerHTML = users.map(u => `
        <tr>
            <td>${u.id}</td>
            <td><strong>${u.username}</strong> (${u.role})</td>
            <td>${u.is_banned ? '🔴 Bị khóa' : '🟢 Hoạt động'}</td>
            <td>
                ${u.role !== 'admin' ? `
                    <button class="${u.is_banned ? '' : 'btn-danger'}" onclick="toggleBan(${u.id}, ${u.is_banned ? 0 : 1})">${u.is_banned ? 'Mở khóa' : 'Khóa'}</button>
                    <button class="btn-secondary" onclick="resetPass(${u.id}, '${u.username}')">Đổi MK</button>
                ` : 'Quản trị viên'}
            </td>
        </tr>
    `).join('');
}

async function toggleBan(userId, banStatus) {
    await fetch('/api/admin/ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, banStatus })
    });
    loadUsers();
}

async function resetPass(userId, username) {
    const newPassword = prompt(`Nhập mật khẩu mới cho tài khoản "${username}":`);
    if (!newPassword) return;
    await fetch('/api/admin/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, newPassword })
    });
    alert('Đã đổi mật khẩu thành công!');
}

async function clearAllImages() {
    if (confirm('CẢNH BÁO: Toàn bộ ảnh đã gửi trên Chat và Bảng tin sẽ bị xóa vĩnh viễn! Tiếp tục?')) {
        await fetch('/api/admin/clear-images', { method: 'DELETE' });
        alert('Đã dọn sạch toàn bộ ảnh!');
    }
}

async function deleteMessage(id) {
    if (confirm('Xóa tin nhắn này?')) {
        await fetch(`/api/admin/message/${id}`, { method: 'DELETE' });
    }
}

async function deletePost(id) {
    if (confirm('Admin: Xóa bài đăng này khỏi Bảng tin?')) {
        await fetch(`/api/admin/post/${id}`, { method: 'DELETE' });
    }
}
