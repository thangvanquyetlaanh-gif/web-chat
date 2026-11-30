module.exports = function(app, db, io, bcrypt, fs, path) {
    function getHotBadge(role, points) {
        if (role === 'admin') return '👑 Admin Tối Thượng';
        if (points >= 15) return '💎 Siêu Sao HOT';
        if (points >= 7) return '🔥 Thành viên HOT';
        if (points >= 2) return '⭐ Thành viên tích cực';
        return '🌱 Thành viên mới';
    }

    app.get('/api/profile/:username', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const viewer = req.session.user;
        db.get(`SELECT username, role, avatar, fullname, gender, phone, birthday, hide_birthday, bio FROM users WHERE username = ?`, [req.params.username], (err, u) => {
            if (!u) return res.status(404).json({ error: 'Không tìm thấy' });
            db.get(`SELECT (SELECT COUNT(*) FROM posts WHERE username = ?) * 2 + (SELECT COUNT(*) FROM post_likes WHERE post_id IN (SELECT id FROM posts WHERE username = ?)) + (SELECT COUNT(*) FROM post_comments WHERE username = ?) AS pts`,
                [u.username, u.username, u.username], (err, row) => {
                    const isSelfOrAdmin = viewer.role === 'admin' || viewer.username === u.username;
                    const displayBirthday = (u.hide_birthday && !isSelfOrAdmin) ? '🔒 Đã ẩn với mọi người' : (u.birthday || 'Chưa cập nhật');
                    res.json({ ...u, birthday: displayBirthday, badge: getHotBadge(u.role, row ? row.pts : 0) });
                });
        });
    });

    app.post('/api/profile', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const { fullname, gender, phone, birthday, hide_birthday, bio } = req.body;
        db.run(`UPDATE users SET fullname = ?, gender = ?, phone = ?, birthday = ?, hide_birthday = ?, bio = ? WHERE id = ?`,
            [fullname, gender, phone, birthday, hide_birthday ? 1 : 0, bio, req.session.user.id], () => res.json({ success: true }));
    });

    app.get('/api/messages/:target', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const me = req.session.user.username, target = req.params.target;
        const sql = target === 'ALL'
            ? `SELECT m.*, u.avatar, u.role FROM messages m LEFT JOIN users u ON m.sender = u.username WHERE m.receiver = 'ALL' ORDER BY m.id ASC LIMIT 150`
            : `SELECT m.*, u.avatar, u.role FROM messages m LEFT JOIN users u ON m.sender = u.username WHERE (m.sender = ? AND m.receiver = ?) OR (m.sender = ? AND m.receiver = ?) ORDER BY m.id ASC LIMIT 150`;
        db.all(sql, target === 'ALL' ? [] : [me, target, target, me], (err, rows) => res.json(rows || []));
    });

    app.get('/api/posts', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const me = req.session.user.username;
        db.all(`SELECT p.*, u.avatar, u.fullname, u.role FROM posts p LEFT JOIN users u ON p.username = u.username ORDER BY p.id DESC LIMIT 50`, [], (err, posts) => {
            if (!posts || !posts.length) return res.json([]);
            db.all(`SELECT * FROM post_likes`, [], (err, likes) => {
                db.all(`SELECT c.*, u.avatar, u.role FROM post_comments c LEFT JOIN users u ON c.username = u.username ORDER BY c.id ASC`, [], (err, cmts) => {
                    res.json(posts.map(p => {
                        const pts = posts.filter(x => x.username === p.username).length * 2 + likes.filter(l => posts.some(x => x.id === l.post_id && x.username === p.username)).length + cmts.filter(c => c.username === p.username).length;
                        return { ...p, badge: getHotBadge(p.role, pts), likeCount: likes.filter(l => l.post_id === p.id).length, isLiked: likes.some(l => l.post_id === p.id && l.username === me), comments: cmts.filter(c => c.post_id === p.id) };
                    }));
                });
            });
        });
    });

    app.post('/api/posts', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        db.run(`INSERT INTO posts (username, content, image_url, shared_from) VALUES (?, ?, ?, ?)`,
            [req.session.user.username, req.body.content, req.body.imageUrl || null, req.body.sharedFrom || null], () => { io.emit('reload_feed'); res.json({ success: true }); });
    });

    app.post('/api/posts/:id/like', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const postId = req.params.id, me = req.session.user.username;
        db.get(`SELECT * FROM post_likes WHERE post_id = ? AND username = ?`, [postId, me], (err, row) => {
            const sql = row ? `DELETE FROM post_likes WHERE post_id = ? AND username = ?` : `INSERT INTO post_likes (post_id, username) VALUES (?, ?)`;
            db.run(sql, [postId, me], () => { io.emit('reload_feed'); res.json({ success: true }); });
        });
    });

    app.post('/api/posts/:id/comment', (req, res) => {
        if (!req.session.user || !req.body.content) return res.status(400).json({ error: 'Lỗi' });
        db.run(`INSERT INTO post_comments (post_id, username, content) VALUES (?, ?, ?)`, [req.params.id, req.session.user.username, req.body.content], () => { io.emit('reload_feed'); res.json({ success: true }); });
    });

    // --- KHU VỰC QUẢN TRỊ ADMIN ---
    const isAdmin = (req, res, next) => (req.session.user && req.session.user.role === 'admin') ? next() : res.status(403).json({ error: 'Cấm' });
    
    app.get('/api/admin/users', isAdmin, (req, res) => db.all(`SELECT id, username, fullname, gender, phone, birthday, hide_birthday, role, is_banned, ban_reason, ban_until FROM users`, [], (e, u) => res.json(u)));
    
    app.post('/api/admin/ban', isAdmin, (req, res) => {
        const { userId, banStatus, reason, hours } = req.body;
        const banUntil = (banStatus && Number(hours) > 0) ? (Date.now() + Number(hours) * 3600000) : 0;
        db.get(`SELECT username FROM users WHERE id = ?`, [userId], (err, u) => {
            db.run(`UPDATE users SET is_banned = ?, ban_reason = ?, ban_until = ? WHERE id = ?`, [banStatus, reason || '', banUntil, userId], () => {
                if (banStatus && u) {
                    const targetSocket = app.get('userSockets').get(u.username);
                    const timeStr = banUntil > 0 ? `đến ${new Date(banUntil).toLocaleString('vi-VN')}` : 'Vĩnh viễn';
                    if (targetSocket) io.to(targetSocket).emit('force_logout', `🚫 Tài khoản của bạn vừa bị Admin khóa!\n• Lý do: ${reason || 'Vi phạm quy định'}\n• Thời hạn: ${timeStr}`);
                }
                res.json({ success: true });
            });
        });
    });

    app.delete('/api/admin/user/:id', isAdmin, (req, res) => {
        db.get(`SELECT username FROM users WHERE id = ?`, [req.params.id], (err, u) => {
            if (!u || u.role === 'admin') return res.status(400).json({ error: 'Không thể xóa Admin' });
            db.run(`DELETE FROM users WHERE id = ?`, [req.params.id]);
            db.run(`DELETE FROM messages WHERE sender = ? OR receiver = ?`, [u.username, u.username]);
            db.run(`DELETE FROM posts WHERE username = ?`, [u.username]);
            db.run(`DELETE FROM post_comments WHERE username = ?`, [u.username]);
            const targetSocket = app.get('userSockets').get(u.username);
            if (targetSocket) io.to(targetSocket).emit('force_logout', '🚫 Tài khoản của bạn đã bị Admin xóa vĩnh viễn khỏi hệ thống!');
            io.emit('reload_all');
            res.json({ success: true });
        });
    });

    app.post('/api/admin/reset-password', isAdmin, async (req, res) => {
        const hashed = await bcrypt.hash(req.body.newPassword, 10);
        db.run(`UPDATE users SET password = ? WHERE id = ?`, [hashed, req.body.userId], () => res.json({ success: true }));
    });

    app.delete('/api/admin/clear-images', isAdmin, (req, res) => {
        fs.readdir('./uploads', (err, files) => {
            if (!err) for (const f of files) fs.unlinkSync(path.join('./uploads', f));
            db.run(`UPDATE messages SET image_url = NULL`);
            db.run(`UPDATE posts SET image_url = NULL`, [], () => { io.emit('reload_all'); res.json({ success: true }); });
        });
    });

    app.delete('/api/admin/message/:id', isAdmin, (req, res) => db.run(`DELETE FROM messages WHERE id = ?`, [req.params.id], () => { io.emit('delete_message', req.params.id); res.json({ success: true }); }));
    app.delete('/api/admin/post/:id', isAdmin, (req, res) => db.run(`DELETE FROM posts WHERE id = ?`, [req.params.id], () => { io.emit('reload_feed'); res.json({ success: true }); }));
    app.delete('/api/admin/comment/:id', isAdmin, (req, res) => db.run(`DELETE FROM post_comments WHERE id = ?`, [req.params.id], () => { io.emit('reload_feed'); res.json({ success: true }); }));
};
