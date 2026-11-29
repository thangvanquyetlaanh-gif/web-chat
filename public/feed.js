function showPostFilePreview() {
    const fileInput = document.getElementById('post-image-input');
    if (fileInput.files && fileInput.files[0]) {
        document.getElementById('post-file-name').innerText = '📎 ' + fileInput.files[0].name;
    }
}

async function createPost() {
    const contentInput = document.getElementById('post-content');
    const fileInput = document.getElementById('post-image-input');
    const content = contentInput.value.trim();
    let imageUrl = null;

    if (fileInput.files && fileInput.files[0]) {
        const formData = new FormData();
        formData.append('image', fileInput.files[0]);
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json();
        if (data.error) return alert(data.error);
        imageUrl = data.imageUrl;
        fileInput.value = '';
        document.getElementById('post-file-name').innerText = '';
    }

    if (!content && !imageUrl) return alert('Hãy viết nội dung hoặc chọn ảnh!');
    await fetch('/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content, imageUrl }) });
    contentInput.value = '';
}

async function toggleLike(postId) { await fetch(`/api/posts/${postId}/like`, { method: 'POST' }); }

async function sendComment(postId) {
    const input = document.getElementById(`cmt-input-${postId}`);
    const content = input.value.trim();
    if (!content) return;
    await fetch(`/api/posts/${postId}/comment`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content }) });
    input.value = '';
}

async function sharePost(author, content, imageUrl) {
    const note = prompt(`Chia sẻ bài của ${author} về Bảng tin.\nLời bình của bạn:`);
    if (note === null) return;
    const fullContent = note ? `${note}\n\n"${content}"` : content;
    await fetch('/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: fullContent, imageUrl, sharedFrom: author }) });
    alert('Đã chia sẻ bài viết!');
}

async function loadPosts() {
    const res = await fetch('/api/posts');
    const posts = await res.json();
    const list = document.getElementById('feed-list');
    list.innerHTML = '';
    posts.forEach(post => {
        const div = document.createElement('div');
        div.className = 'post-card';
        let adminDel = currentUser.role === 'admin' ? `<button class="btn-danger" style="padding:4px 8px; font-size:12px;" onclick="deletePost(${post.id})">Xóa</button>` : '';
        let sharedBadge = post.shared_from ? `<div class="shared-badge">🔄 Đã chia sẻ từ <strong>${post.shared_from}</strong></div>` : '';
        let imgHtml = post.image_url ? `<img class="post-img" src="${post.image_url}" onclick="window.open(this.src)">` : '';
        let avatarSrc = post.avatar || 'https://flaticon.com';

        let commentsHtml = (post.comments || []).map(c => `
            <div class="comment-item">
                <img src="${c.avatar || avatarSrc}" onclick="viewUserProfile('${c.username}')">
                <div class="comment-bubble">
                    <strong style="cursor:pointer;" onclick="viewUserProfile('${c.username}')">${c.username} ${c.role === 'admin' ? '👑' : ''}</strong>: ${c.content}
                    ${currentUser.role === 'admin' ? `<span style="color:red; cursor:pointer; font-size:11px; margin-left:6px;" onclick="deleteComment(${c.id})">[Xóa]</span>` : ''}
                </div>
            </div>
        `).join('');

        const safeContent = (post.content || '').replace(/'/g, "\\'").replace(/\n/g, " ");
        div.innerHTML = `
            <div class="post-header">
                <div class="post-author" onclick="viewUserProfile('${post.username}')">
                    <img src="${avatarSrc}">
                    <div>
                        <strong>${post.fullname || post.username}</strong> <span class="badge-pill">${post.badge}</span>
                        <div class="post-time">${new Date(post.timestamp).toLocaleString('vi-VN')}</div>
                    </div>
                </div>
                ${adminDel}
            </div>
            ${sharedBadge}<div class="post-body">${post.content || ''}</div>${imgHtml}
            <div class="post-interactions">
                <button class="interact-btn ${post.isLiked ? 'liked' : ''}" onclick="toggleLike(${post.id})">${post.isLiked ? '❤️ Đã thích' : '🤍 Thích'} (${post.likeCount})</button>
                <button class="interact-btn" onclick="document.getElementById('cmt-input-${post.id}').focus()">💬 Bình luận (${post.comments.length})</button>
                <button class="interact-btn" onclick="sharePost('${post.username}', '${safeContent}', '${post.image_url || ''}')">🔄 Chia sẻ</button>
            </div>
            <div class="comment-section">
                ${commentsHtml}
                <div class="comment-input-row">
                    <input type="text" id="cmt-input-${post.id}" placeholder="Viết bình luận..." onkeypress="if(event.key==='Enter') sendComment(${post.id})">
                    <button onclick="sendComment(${post.id})">Gửi</button>
                </div>
            </div>
        `;
        list.appendChild(div);
    });
}
