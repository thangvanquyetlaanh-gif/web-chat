const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const MONGO_URI = 'mongodb+srv://admin:chimcanhcut123@admin.qilql4o.mongodb.net/chimcanhcut?retryWrites=true&w=majority';
const DEFAULT_AVATAR = 'https://flaticon.com';

const userSchema = new mongoose.Schema({
    username: { type: String, unique: true, required: true },
    password: String,
    role: { type: String, default: 'user' },
    avatar: { type: String, default: DEFAULT_AVATAR },
    fullname: { type: String, default: '' },
    gender: { type: String, default: 'Khác' },
    phone: { type: String, default: '' },
    birthday: { type: String, default: '' },
    hide_birthday: { type: Boolean, default: false },
    bio: { type: String, default: '' },
    game_points: { type: Number, default: 0 },
    is_banned: { type: Boolean, default: false },
    ban_reason: { type: String, default: '' },
    ban_until: { type: Number, default: 0 }
});

const messageSchema = new mongoose.Schema({
    sender: String,
    receiver: { type: String, default: 'ALL' },
    content: String,
    image_url: { type: String, default: null },
    timestamp: { type: Date, default: Date.now }
});

const postSchema = new mongoose.Schema({
    username: String,
    content: String,
    image_url: { type: String, default: null },
    shared_from: { type: String, default: null },
    likes: [String],
    comments: [{
        username: String,
        content: String,
        timestamp: { type: Date, default: Date.now }
    }],
    timestamp: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);
const Message = mongoose.model('Message', messageSchema);
const Post = mongoose.model('Post', postSchema);

async function connectDB() {
    await mongoose.connect(MONGO_URI);
    console.log('✅ Đã kết nối MongoDB Atlas thành công!');
    await User.updateMany(
        { avatar: { $in: ['', null, 'https://flaticon.com'] } },
        { avatar: DEFAULT_AVATAR }
    );
    const adminExists = await User.findOne({ username: 'admin' });
    if (!adminExists) {
        const hashedPassword = await bcrypt.hash('123456', 10);
        await User.create({
            username: 'admin',
            password: hashedPassword,
            role: 'admin',
            fullname: 'Admin Tối Thượng'
        });
    }
}

module.exports = { connectDB, User, Message, Post, DEFAULT_AVATAR };
