module.exports = function(app, db, io, bcrypt, fs, path) {
    app.get('/api/profile/:username', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        db.get(`SELECT username, role, avatar, fullname, phone, birthday, bio FROM users WHERE username = ?`, [req.params.username], (err, user) => {
            if (!user) return res.status(404).json({ error: 'Không tìm thấy' });
            res.json(user);
        });
    });

    app.post('/api/profile', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const { fullname, phone, birthday, bio } = req.body;
        db.run(`UPDATE users SET fullname = ?, phone = ?, birthday = ?, bio = ? WHERE id = ?`, [fullname, phone, birthday, bio, req.session.user.id], () => res.json({ success: true }));
    });

    app.get('/api/messages/:target', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const me = req.session.user.username, target = req.params.target;
        const sql = target === 'ALL'
            ? `SELECT m.*, u.avatar FROM messages m LEFT JOIN users u ON m.sender = u.username WHERE m.receiver = 'ALL' ORDER BY m.id ASC LIMIT 150`
            : `SELECT m.*, u.avatar FROM messages m LEFT JOIN users u ON m.sender = u.username WHERE (m.sender = ? AND m.receiver = ?) OR (m.sender = ? AND m.receiver = ?) ORDER BY m.id ASC LIMIT 150`;
        db.all(sql, target === 'ALL' ? [] : [me, target, target, me], (err, rows) => res.json(rows || []));
    });

    app.get('/api/posts', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const me = req.session.user.username;
        db.all(`SELECT p.*, u.avatar, u.fullname FROM posts p LEFT JOIN users u ON p.username = u.username ORDER BY p.id DESC LIMIT 50`, [], (err, posts) => {
            if (!posts || !posts.length) return res.json([]);
            db.all(`SELECT * FROM post_likes`, [], (err, likes) => {
                db.all(`SELECT c.*, u.avatar FROM post_comments c LEFT JOIN users u ON c.username = u.username ORDER BY c.id ASC`, [], (err, cmts) => {
                    res.json(posts.map(p => ({
                        ...p,
                        likeCount: likes.filter(l => l.post_id === p.id).length,
                        isLiked: likes.some(l => l.post_id === p.id && l.username === me),
                        comments: cmts.filter(c => c.post_id === p.id)
                    })));
                });
            });
        });
    });

    app.post('/api/posts', (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        db.run(`INSERT INTO posts (username, content, image_url, shared_from) VALUES (?, ?, ?, ?)`,
            [req.session.user.username, req.body.content, req.body.imageUrl || null, req.body.sharedFrom || null], () => {
                io.emit('reload_feed');
                res.json({ success: true });
            });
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
        db.run(`INSERT INTO post_comments (post_id, username, content) VALUES (?, ?, ?)`, [req.params.id, req.session.user.username, req.body.content], () => {
            io.emit('reload_feed');
            res.json({ success: true });
        });
    });

    const isAdmin = (req, res, next) => (req.session.user && req.session.user.role === 'admin') ? next() : res.status(403).json({ error: 'Cấm' });
    app.get('/api/admin/users', isAdmin, (req, res) => db.all(`SELECT id, username, fullname, phone, birthday, role, is_banned FROM users`, [], (e, u) => res.json(u)));
    app.post('/api/admin/ban', isAdmin, (req, res) => db.run(`UPDATE users SET is_banned = ? WHERE id = ?`, [req.body.banStatus, req.body.userId], () => res.json({ success: true })));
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
