function toggleAdminPanel() {
    const panel = document.getElementById('admin-panel');
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) loadUsers();
}

async function loadUsers() {
    const res = await fetch('/api/admin/users');
    const users = await res.json();
    document.getElementById('user-list').innerHTML = users.map(u => {
        let banInfo = '🟢 Hoạt động';
        if (u.is_banned) {
            const timeStr = u.ban_until > 0 ? `đến ${new Date(u.ban_until).toLocaleString('vi-VN')}` : 'Vĩnh viễn';
            banInfo = `🔴 Khóa (${u.ban_reason || 'Vi phạm'} - ${timeStr})`;
        }
        return `
        <tr>
            <td>${u.id}</td>
            <td><strong>${u.username}</strong></td>
            <td>${u.fullname || '-'}</td>
            <td>${u.gender || '-'}</td>
            <td>${u.phone || '-'}</td>
            <td>${u.birthday || '-'} ${u.hide_birthday ? '(Ẩn)' : ''}</td>
            <td>${banInfo}</td>
            <td>
                ${u.role !== 'admin' ? `
                    <button class="${u.is_banned ? '' : 'btn-warning'}" onclick="toggleBan(${u.id}, ${u.is_banned ? 0 : 1})">${u.is_banned ? 'Mở khóa' : 'Khóa'}</button>
                    <button class="btn-secondary" onclick="resetPass(${u.id}, '${u.username}')">Đổi MK</button>
                    <button class="btn-danger" onclick="deleteUser(${u.id}, '${u.username}')">Xóa TK</button>
                ` : '👑 Admin Tối Thượng'}
            </td>
        </tr>`;
    }).join('');
}

async function toggleBan(userId, banStatus) {
    let reason = '', hours = 0;
    if (banStatus === 1) {
        reason = prompt('Nhập lý do khóa tài khoản này:');
        if (reason === null) return;
        hours = prompt('Nhập số giờ khóa (Nhập 0 để khóa vĩnh viễn):', '24');
        if (hours === null) return;
    }
    await fetch('/api/admin/ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, banStatus, reason, hours })
    });
    loadUsers();
}

async function deleteUser(userId, username) {
    if (!confirm(`CẢNH BÁO: Xóa vĩnh viễn tài khoản "${username}" và toàn bộ bài viết/tin nhắn của họ?`)) return;
    await fetch(`/api/admin/user/${userId}`, { method: 'DELETE' });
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
