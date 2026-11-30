const riddles = [
    { q: "Con gì đập thì sống, không đập thì chết?", opts: ["Con tim", "Con muỗi", "Con quay", "Con cá"], a: 0 },
    { q: "Cái gì càng rửa càng bẩn?", opts: ["Cái bát", "Nước", "Quần áo", "Đôi tay"], a: 1 },
    { q: "Bệnh gì bác sĩ bó tay?", opts: ["Đau đầu", "Cảm cúm", "Gãy tay", "Đau bụng"], a: 2 },
    { q: "Con đường nào dài nhất?", opts: ["Đường cao tốc", "Đường đời", "Đường xích đạo", "Đường hầm"], a: 1 },
    { q: "Cái gì của mình nhưng người khác dùng nhiều hơn mình?", opts: ["Tiền bạc", "Điện thoại", "Tên của mình", "Xe máy"], a: 2 },
    { q: "Quần rộng nhất là quần gì?", opts: ["Quần đùi", "Quần đảo", "Quần chúng", "Quần jean"], a: 1 },
    { q: "Chim cánh cụt sống tự nhiên ở đâu?", opts: ["Bắc Cực", "Nam Cực", "Sa mạc", "Rừng rậm"], a: 1 }
];
let currentAnswerIndex = 0, currentReward = 5;

function startGame(type) {
    document.getElementById('game-play-box').classList.remove('hidden');
    const catEl = document.getElementById('game-category'), qEl = document.getElementById('game-question'), optsEl = document.getElementById('game-options');
    if (type === 'riddle') {
        currentReward = 5;
        catEl.innerText = '🧩 ĐỐ VUI DÂN GIAN (+5 ĐIỂM VIP)';
        const item = riddles[Math.floor(Math.random() * riddles.length)];
        qEl.innerText = item.q;
        currentAnswerIndex = item.a;
        optsEl.innerHTML = item.opts.map((opt, idx) => `<button class="btn-secondary" style="text-align:left;" onclick="checkAnswer(${idx}, 'riddle')">${String.fromCharCode(65 + idx)}. ${opt}</button>`).join('');
    } else {
        currentReward = 10;
        catEl.innerText = '🧠 HACK NÃO TOÁN HỌC (+10 ĐIỂM VIP)';
        const a = Math.floor(Math.random() * 20) + 5, b = Math.floor(Math.random() * 15) + 3, c = Math.floor(Math.random() * 10) + 2;
        const correct = a * b - c;
        qEl.innerText = `Tính nhẩm nhanh: (${a} × ${b}) - ${c} = ?`;
        let choices = [correct, correct + 10, correct - 5, correct + 2].sort(() => Math.random() - 0.5);
        currentAnswerIndex = choices.indexOf(correct);
        optsEl.innerHTML = choices.map((val, idx) => `<button class="btn-secondary" style="text-align:left;" onclick="checkAnswer(${idx}, 'math')">${String.fromCharCode(65 + idx)}. ${val}</button>`).join('');
    }
}

async function checkAnswer(selectedIdx, type) {
    if (selectedIdx === currentAnswerIndex) {
        const res = await fetch('/api/game/win', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ points: currentReward }) });
        const data = await res.json();
        if (data.success) {
            alert(`🎉 CHÍNH XÁC! +${currentReward} điểm!\nDanh hiệu: ${data.badge}`);
            document.getElementById('my-game-points').innerText = data.game_points;
            document.getElementById('my-badge').innerText = data.badge;
            loadLeaderboard();
            startGame(type);
        }
    } else { alert('❌ Sai rồi! Thử câu khác nhé.'); startGame(type); }
}

async function loadLeaderboard() {
    const res = await fetch('/api/game/leaderboard');
    if (!res.ok) return;
    const list = await res.json();
    document.getElementById('leaderboard-list').innerHTML = list.map((u, idx) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid #eee;">
            <div style="display:flex; align-items:center; gap:8px; cursor:pointer;" onclick="viewUserProfile('${u.username}')">
                <strong>#${idx + 1}</strong><img src="${u.avatar}" style="width:30px; height:30px; border-radius:50%; object-fit:cover;">
                <div><div style="font-weight:bold; font-size:14px;">${u.fullname || u.username}</div><div style="font-size:11px; color:#d97706;">${u.badge}</div></div>
            </div>
            <strong style="color:#0084ff;">${u.game_points} đ</strong>
        </div>`).join('');
}
