module.exports = function(app, db, io, bcrypt, fs, path) {
    db.run(`ALTER TABLE users ADD COLUMN game_points INTEGER DEFAULT 0`, () => {});

    function getVipBadge(role, gamePoints, socialPoints) {
        if (role === 'admin') return '👑 Admin Tối Thượng';
        if (gamePoints >= 100) return '👑 VIP Kim Cương';
        if (gamePoints >= 50) return '💎 VIP Vàng';
        if (gamePoints >= 20) return '⭐ VIP Bạc';
        if (socialPoints >= 7) return '🔥 Thành viên HOT';
        return '🐧 Chim Cánh Cụt Tập Sự';
    }

    app.post('/api/game/win', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const addPoints = Number(req.body.points) || 5;
        db.run(`UPDATE users SET game_points = COALESCE(game_points, 0) + ? WHERE id = ?`, [addPoints, req.session.user.id], () => {
            db.get(`SELECT role, game_points FROM users WHERE id = ?`, [req.session.user.id], (err, u) => {
                res.json({ success: true, game_points: u.game_points, badge: getVipBadge(u.role, u.game_points, 0) });
            });
        });
    });

    app.get('/api/game/leaderboard', (req, res) => {
        db.all(`SELECT username, fullname, avatar, role, COALESCE(game_points, 0) as game_points FROM users WHERE is_banned = 0 ORDER BY game_points DESC LIMIT 10`, [], (err, rows) => {
            res.json((rows || []).map(u => ({ ...u, badge: getVipBadge(u.role, u.game_points, 0) })));
        });
    });

    app.get('/api/profile/:username', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const viewer = req.session.user;
        db.get(`SELECT username, role, avatar, fullname, gender, phone, birthday, hide_birthday, bio, COALESCE(game_points, 0) as game_points FROM users WHERE username = ?`, [req.params.username], (err, u) => {
            if (!u) return res.status(404).json({ error: 'Không tìm thấy' });
            const isSelfOrAdmin = viewer.role === 'admin' || viewer.username === u.username;
            const displayBirthday = (u.hide_birthday && !isSelfOrAdmin) ? '🔒 Đã ẩn' : (u.birthday || 'Chưa cập nhật');
            res.json({ ...u, birthday: displayBirthday, badge: getVipBadge(u.role, u.game_points, 0) });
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
            ? `SELECT m.*, u.avatar, u.role, COALESCE(u.game_points, 0) as game_points FROM messages m LEFT JOIN users u ON m.sender = u.username WHERE m.receiver = 'ALL' ORDER BY m.id ASC LIMIT 150`
            : `SELECT m.*, u.avatar, u.role, COALESCE(u.game_points, 0) as game_points FROM messages m LEFT JOIN users u ON m.sender = u.username WHERE (m.sender = ? AND m.receiver = ?) OR (m.sender = ? AND m.receiver = ?) ORDER BY m.id ASC LIMIT 150`;
        db.all(sql, target === 'ALL' ? [] : [me, target, target, me], (err, rows) => res.json((rows || []).map(r => ({ ...r, badge: getVipBadge(r.role, r.game_points, 0) }))));
    });

    app.get('/api/posts', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const me = req.session.user.username;
        db.all(`SELECT p.*, u.avatar, u.fullname, u.role, COALESCE(u.game_points, 0) as game_points FROM posts p LEFT JOIN users u ON p.username = u.username ORDER BY p.id DESC LIMIT 50`, [], (err, posts) => {
            if (!posts || !posts.length) return res.json([]);
            db.all(`SELECT * FROM post_likes`, [], (err, likes) => {
                db.all(`SELECT c.*, u.avatar, u.role FROM post_comments c LEFT JOIN users u ON c.username = u.username ORDER BY c.id ASC`, [], (err, cmts) => {
                    res.json(posts.map(p => ({ ...p, badge: getVipBadge(p.role, p.game_points, 0), likeCount: likes.filter(l => l.post_id === p.id).length, isLiked: likes.some(l => l.post_id === p.id && l.username === me), comments: cmts.filter(c => c.post_id === p.id) })));
                });
            });
        });
    });

    app.post('/api/posts', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        db.run(`INSERT INTO posts (username, content, image_url, shared_from) VALUES (?, ?, ?, ?)`, [req.session.user.username, req.body.content, req.body.imageUrl || null, req.body.sharedFrom || null], () => { io.emit('reload_feed'); res.json({ success: true }); });
    });

    app.post('/api/posts/:id/like', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const postId = req.params.id, me = req.session.user.username;
        db.get(`SELECT * FROM post_likes WHERE post_id = ? AND username = ?`, [postId, me], (err, row) => {
            db.run(row ? `DELETE FROM post_likes WHERE post_id = ? AND username = ?` : `INSERT INTO post_likes (post_id, username) VALUES (?, ?)`, [postId, me], () => { io.emit('reload_feed'); res.json({ success: true }); });
        });
    });

    app.post('/api/posts/:id/comment', (req, res) => {
        if (!req.session.user || !req.body.content) return res.status(400).json({ error: 'Lỗi' });
        db.run(`INSERT INTO post_comments (post_id, username, content) VALUES (?, ?, ?)`, [req.params.id, req.session.user.username, req.body.content], () => { io.emit('reload_feed'); res.json({ success: true }); });
    });
    // API Tự đổi mật khẩu cá nhân (Dùng cho cả Admin và Thành viên)
    app.post('/api/change-password', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const { oldPassword, newPassword } = req.body;
        if (!oldPassword || !newPassword) return res.status(400).json({ error: 'Nhập đủ mật khẩu cũ và mới!' });
        db.get(`SELECT password FROM users WHERE id = ?`, [req.session.user.id], async (err, user) => {
            if (!user || !(await bcrypt.compare(oldPassword, user.password))) {
                return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng!' });
            }
            const hashed = await bcrypt.hash(newPassword, 10);
            db.run(`UPDATE users SET password = ? WHERE id = ?`, [hashed, req.session.user.id], () => {
                res.json({ success: true });
            });
        });
    });
    app.post('/api/change-password', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const { oldPassword, newPassword } = req.body;
        if (!oldPassword || !newPassword) return res.status(400).json({ error: 'Nhập đủ mật khẩu cũ và mới!' });
        const u = await User.findOne({ username: req.session.user.username });
        if (!u || !(await bcrypt.compare(oldPassword, u.password))) {
            return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng!' });
        }
        u.password = await bcrypt.hash(newPassword, 10);
        await u.save();
        res.json({ success: true });
    });
    const isAdmin = (req, res, next) => (req.session.user && req.session.user.role === 'admin') ? next() : res.status(403).json({ error: 'Cấm' });
    app.get('/api/admin/users', isAdmin, (req, res) => db.all(`SELECT id, username, fullname, gender, phone, birthday, hide_birthday, role, COALESCE(game_points, 0) as game_points, is_banned, ban_reason, ban_until FROM users`, [], (e, u) => res.json(u)));
    app.post('/api/admin/ban', isAdmin, (req, res) => {
        const { userId, banStatus, reason, hours } = req.body;
        const banUntil = (banStatus && Number(hours) > 0) ? (Date.now() + Number(hours) * 3600000) : 0;
        db.run(`UPDATE users SET is_banned = ?, ban_reason = ?, ban_until = ? WHERE id = ?`, [banStatus, reason || '', banUntil, userId], () => res.json({ success: true }));
    });
    app.delete('/api/admin/user/:id', isAdmin, (req, res) => { db.run(`DELETE FROM users WHERE id = ? AND role != 'admin'`, [req.params.id], () => res.json({ success: true })); });
    app.post('/api/admin/reset-password', isAdmin, async (req, res) => { const h = await bcrypt.hash(req.body.newPassword, 10); db.run(`UPDATE users SET password = ? WHERE id = ?`, [h, req.body.userId], () => res.json({ success: true })); });
    app.delete('/api/admin/clear-images', isAdmin, (req, res) => { fs.readdir('./uploads', (e, f) => { if (!e) for (const x of f) fs.unlinkSync(path.join('./uploads', x)); db.run(`UPDATE messages SET image_url = NULL`); db.run(`UPDATE posts SET image_url = NULL`, [], () => { io.emit('reload_all'); res.json({ success: true }); }); }); });
    app.delete('/api/admin/message/:id', isAdmin, (req, res) => db.run(`DELETE FROM messages WHERE id = ?`, [req.params.id], () => { io.emit('delete_message', req.params.id); res.json({ success: true }); }));
    app.delete('/api/admin/post/:id', isAdmin, (req, res) => db.run(`DELETE FROM posts WHERE id = ?`, [req.params.id], () => { io.emit('reload_feed'); res.json({ success: true }); }));
    app.delete('/api/admin/comment/:id', isAdmin, (req, res) => db.run(`DELETE FROM post_comments WHERE id = ?`, [req.params.id], () => { io.emit('reload_feed'); res.json({ success: true }); }));
};
