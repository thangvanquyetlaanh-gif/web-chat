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
            <td><strong>${u.username}</strong></td>
            <td>${u.fullname || '-'}</td>
            <td>${u.gender || '-'}</td>
            <td>${u.phone || '-'}</td>
            <td>${u.birthday || '-'} ${u.hide_birthday ? '(Đang ẩn)' : ''}</td>
            <td>${u.is_banned ? '🔴 Khóa' : '🟢 Mở'}</td>
            <td>
                ${u.role !== 'admin' ? `
                    <button class="${u.is_banned ? '' : 'btn-danger'}" onclick="toggleBan(${u.id}, ${u.is_banned ? 0 : 1})">${u.is_banned ? 'Mở khóa' : 'Khóa'}</button>
                    <button class="btn-secondary" onclick="resetPass(${u.id}, '${u.username}')">Đổi MK</button>
                ` : '👑 Admin Tối Thượng'}
            </td>
        </tr>
    `).join('');
}

async function toggleBan(userId, banStatus) {
    await fetch('/api/admin/ban', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, banStatus }) });
    loadUsers();
}

async function resetPass(userId, username) {
    const newPassword = prompt(`Nhập mật khẩu mới cho "${username}":`);
    if (!newPassword) return;
    await fetch('/api/admin/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, newPassword }) });
    alert('Đã đổi mật khẩu!');
}

async function clearAllImages() {
    if (confirm('Xóa vĩnh viễn toàn bộ ảnh trên hệ thống?')) {
        await fetch('/api/admin/clear-images', { method: 'DELETE' });
        alert('Đã dọn sạch ảnh!');
    }
}

async function deleteMessage(id) { if (confirm('Xóa tin nhắn?')) await fetch(`/api/admin/message/${id}`, { method: 'DELETE' }); }
async function deletePost(id) { if (confirm('Xóa bài đăng?')) await fetch(`/api/admin/post/${id}`, { method: 'DELETE' }); }
async function deleteComment(id) { if (confirm('Xóa bình luận?')) await fetch(`/api/admin/comment/${id}`, { method: 'DELETE' }); }
