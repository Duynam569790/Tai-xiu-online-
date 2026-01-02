console.log('🚀 SCRIPT.JS VERSION 17 LOADED - CHIP LOCKED WHEN BETTING CLOSED');
console.log('📅 Loaded at:', new Date().toISOString());

const socket = io();

socket.on('connect', () => {
    console.log('✅✅✅ PLAYER SOCKET CONNECTED! ID:', socket.id);
});

socket.on('disconnect', () => {
    console.log('❌ PLAYER SOCKET DISCONNECTED');
});

let currentUser = null;
let sessionId = null;
let selectedBetType = null;
let currentBets = {};
let isBettingAllowed = false;
let isLocked = false;
let lockTimer = null;
let autoLockTimer = null;
let autoUnlockAfterResultTimer = null;
let countdownInterval = null;
let wakeLock = null;
let isPiPEnabled = false;
let currentPlayerId = null;
let isVideoControlLocked = true;
let expectedCloseAtTimestamp = null;
let preCloseLockTimer = null;
let isVideoAudioActive = false; // ✅ Flag để track video audio state

function authFetch(url, options = {}) {
    const headers = options.headers || {};
    headers['x-session-id'] = sessionId;
    return fetch(url, { ...options, headers })
        .then(response => {
            if (response.status === 401) {
                showUnauthorizedNotification();
            }
            return response;
        });
}

function showUnauthorizedNotification() {
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 50%;
        transform: translateX(-50%);
        background: linear-gradient(135deg, #ff6b6b 0%, #ee5a6f 100%);
        color: white;
        padding: 20px 30px;
        border-radius: 15px;
        font-size: 16px;
        font-weight: bold;
        z-index: 10000;
        box-shadow: 0 8px 32px rgba(0,0,0,0.4);
        text-align: center;
        animation: slideUp 0.3s ease-out;
        max-width: 90%;
        line-height: 1.6;
    `;
    
    notification.innerHTML = `⚠️ Phiên đăng nhập đã hết hạn!`;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.remove();
        logout();
    }, 1000);
}

async function initMediaFeatures() {
    if ('wakeLock' in navigator) {
        try {
            wakeLock = await navigator.wakeLock.request('screen');
            console.log('✅ Wake Lock activated');
        } catch (err) {
            console.log('⚠️ Wake Lock error:', err);
        }
    }
    
    if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
            title: 'Game Tài Xỉu - Trực Tiếp',
            artist: 'Live Casino',
            artwork: [
                { src: '/icon_from_uploaded_optimized_512x512.png', sizes: '512x512', type: 'image/png' }
            ]
        });
        
        console.log('✅ Media Session API initialized');
    }
}

document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') {
        if (wakeLock === null && 'wakeLock' in navigator) {
            try {
                wakeLock = await navigator.wakeLock.request('screen');
                console.log('🔄 Wake Lock reactivated');
            } catch (err) {
                console.log('⚠️ Wake Lock error:', err);
            }
        }
        
        if (socket && !socket.connected) {
            console.log('🔄 Reconnecting socket...');
            socket.connect();
        }
    }
});

socket.on('connect', () => {
    console.log('✅ Socket connected, ID:', socket.id);
    if (currentUser && sessionId) {
        console.log('👤 Sending userOnline for:', currentUser.username);
        socket.emit('userOnline', {
            userId: currentUser.id,
            username: currentUser.username,
            role: currentUser.role,
            sessionId: sessionId
        });
    } else {
        console.log('⚠️ No currentUser or sessionId, not sending userOnline');
    }
});

socket.on('disconnect', () => {
    console.log('⚠️ Socket disconnected');
});

socket.on('reconnect', () => {
    console.log('🔄 Socket reconnected');
    if (currentUser && sessionId) {
        socket.emit('userOnline', {
            userId: currentUser.id,
            username: currentUser.username,
            role: currentUser.role,
            sessionId: sessionId
        });
    }
});

socket.on('forceLogout', (data) => {
    console.log('🚫 Force logout:', data.message);
    showAutoNotification('⚠️ ' + data.message);
    setTimeout(() => {
        localStorage.removeItem('sessionId');
        localStorage.removeItem('currentUser');
        logout();
    }, 2000);
});

socket.on('playerVideoControlStatus', (data) => {
    isVideoControlLocked = data.isLocked;
    
    const boxC3 = document.getElementById('boxC3');
    const boxC3_1 = document.getElementById('boxC3_1');
    const boxC5 = document.getElementById('boxC5');
    
    if (isVideoControlLocked) {
        console.log('🔒 Admin đã KHÓA chức năng chọn video');
        if (boxC3) {
            boxC3.style.opacity = '0.5';
            boxC3.style.pointerEvents = 'none';
            boxC3.style.cursor = 'not-allowed';
        }
        if (boxC3_1) {
            boxC3_1.style.opacity = '0.5';
            boxC3_1.style.pointerEvents = 'none';
            boxC3_1.style.cursor = 'not-allowed';
        }
        if (boxC5) {
            boxC5.style.opacity = '0.5';
            boxC5.style.pointerEvents = 'none';
            boxC5.style.cursor = 'not-allowed';
        }
    } else {
        console.log('🔓 Admin đã MỞ KHÓA chức năng chọn video');
        if (boxC3) {
            boxC3.style.opacity = '1';
            boxC3.style.pointerEvents = 'auto';
            boxC3.style.cursor = 'pointer';
        }
        if (boxC3_1) {
            boxC3_1.style.opacity = '1';
            boxC3_1.style.pointerEvents = 'auto';
            boxC3_1.style.cursor = 'pointer';
        }
        if (boxC5) {
            boxC5.style.opacity = '1';
            boxC5.style.pointerEvents = 'auto';
            boxC5.style.cursor = 'pointer';
        }
    }
});

socket.on('playerControlLocked', (data) => {
    console.log('⚠️ ' + data.message);
});

function getPlayerIdFromURL() {
    const path = window.location.pathname;
    const parts = path.split('/');
    // Hỗ trợ cả /player/:playerId và /sv388@/:playerId
    if (parts.length >= 3 && (parts[1] === 'player' || parts[1] === 'sv388@') && parts[2] !== '') {
        return parts[2];
    }
    return null;
}

async function loadPlayerInfo() {
    const playerId = getPlayerIdFromURL();
    
    if (!playerId) {
        return;
    }
    
    currentPlayerId = playerId;
    
    try {
        const response = await fetch(`/api/player-by-id/${playerId}`);
        const data = await response.json();
        
        if (data.success) {
            document.getElementById('displayPlayerId').textContent = data.player.playerId;
            document.getElementById('displayNickname').textContent = data.player.nickname;
            document.getElementById('playerIdDisplay').style.display = 'block';
            document.getElementById('playerNicknameDisplay').style.display = 'block';
            document.getElementById('loginTitle').style.display = 'none';
            document.getElementById('playerUsername').style.display = 'none';
            document.getElementById('playerPassword').placeholder = 'Nhập mật khẩu';
        } else {
            document.getElementById('notFoundMessage').style.display = 'block';
        }
    } catch (error) {
        console.error('Error loading player info:', error);
        document.getElementById('notFoundMessage').style.display = 'block';
    }
}

function playerLogin() {
    const playerId = currentPlayerId;
    let username, password;
    
    if (playerId) {
        password = document.getElementById('playerPassword').value;
        
        if (!password) {
            document.getElementById('loginError').textContent = 'Vui lòng nhập mật khẩu';
            return;
        }
        
        fetch(`/api/player-login/${playerId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                currentUser = data.user;
                sessionId = data.sessionId;
                localStorage.setItem('sessionId', sessionId);
                localStorage.setItem('user', JSON.stringify(currentUser));
                document.getElementById('loginModal').style.display = 'none';
                document.getElementById('gamePanel').style.display = 'block';
                
                // Đảm bảo gamePanel hiển thị đúng (toàn màn hình)
                const gamePanel = document.getElementById('gamePanel');
                gamePanel.style.position = 'fixed';
                gamePanel.style.top = '0';
                gamePanel.style.left = '0';
                gamePanel.style.width = '100%';
                gamePanel.style.height = '100%';
                gamePanel.style.zIndex = '1000';
                gamePanel.style.background = '#000';
                
                initGame();
            } else {
                document.getElementById('loginError').textContent = data.message || 'Mật khẩu không đúng';
            }
        });
    } else {
        username = document.getElementById('playerUsername').value;
        password = document.getElementById('playerPassword').value;

        fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success && data.user.role === 'player') {
                currentUser = data.user;
                sessionId = data.sessionId;
                localStorage.setItem('sessionId', sessionId);
                localStorage.setItem('user', JSON.stringify(currentUser));
                document.getElementById('loginModal').style.display = 'none';
                document.getElementById('gamePanel').style.display = 'block';
                
                // Đảm bảo gamePanel hiển thị đúng
                const gamePanel = document.getElementById('gamePanel');
                gamePanel.style.position = 'fixed';
                gamePanel.style.top = '0';
                gamePanel.style.left = '0';
                gamePanel.style.width = '100%';
                gamePanel.style.height = '100%';
                gamePanel.style.zIndex = '1000';
                gamePanel.style.background = '#000';
                
                initGame();
            } else {
                document.getElementById('loginError').textContent = 'Sai tên đăng nhập hoặc mật khẩu';
            }
        });
    }
}

let selectedChipAmount = 0;
let tempSelectedModalChips = [];

function selectChip(e, amount) {
    // ⛔ CHẶN: Không cho chọn chip khi ngưng cửa
    if (!isBettingAllowed) {
        console.log('⛔ CHẶN: Đang ngưng cửa - Không cho chọn chip!');
        playSound('error');
        showAutoNotification('⏳ Đang ngưng cửa - Không thể chọn chip!');
        return;
    }
    
    const clickedChip = e.currentTarget;
    
    // Nếu chip đã được chọn, bấm lần 2 sẽ bỏ chọn
    if (clickedChip.classList.contains('chip-selected')) {
        clickedChip.classList.remove('chip-selected');
        selectedChipAmount = 0;
        playSound('click');
        return;
    }
    
    // Bỏ chọn tất cả chip khác
    document.querySelectorAll('.chip:not(.chip-modal)').forEach(chip => {
        chip.classList.remove('chip-selected');
    });
    
    // Chọn chip hiện tại
    clickedChip.classList.add('chip-selected');
    selectedChipAmount = amount;
    
    playSound('click');
}

function deselectChip(e) {
    if (e) {
        e.stopPropagation(); // Ngăn trigger onclick
        e.preventDefault();
    }
    
    selectedChipAmount = 0;
    document.querySelectorAll('.chip:not(.chip-modal)').forEach(chip => {
        chip.classList.remove('chip-selected');
    });
    playSound('click');
}

function toggleModalChip(amount) {
    // ⛔ CHẶN: Không cho chọn chip khi ngưng cửa
    if (!isBettingAllowed) {
        console.log('⛔ CHẶN: Đang ngưng cửa - Không cho chọn chip!');
        playSound('error');
        showAutoNotification('⏳ Đang ngưng cửa - Không thể chọn chip!');
        return;
    }
    
    const index = tempSelectedModalChips.indexOf(amount);
    
    if (index > -1) {
        tempSelectedModalChips.splice(index, 1);
    } else {
        if (tempSelectedModalChips.length >= 5) {
            showAutoNotification('⚠️ Chỉ được chọn tối đa 5 chip!');
            playSound('error');
            return;
        }
        tempSelectedModalChips.push(amount);
    }
    
    const chipElement = event.currentTarget;
    chipElement.classList.toggle('chip-selected');
    
    const countElement = document.getElementById('selectedChipCount');
    if (countElement) {
        countElement.textContent = tempSelectedModalChips.length;
    }
    
    playSound('click');
}

function showExtraChipsModal() {
    // ⛔ CHẶN: Không cho mở modal chip khi ngưng cửa
    if (!isBettingAllowed) {
        console.log('⛔ CHẶN: Đang ngưng cửa - Không cho mở modal chip!');
        playSound('error');
        showAutoNotification('⏳ Đang ngưng cửa - Không thể chọn chip!');
        return;
    }
    
    const modal = document.getElementById('extraChipsModal');
    if (modal) {
        modal.style.display = 'flex';
        tempSelectedModalChips = [];
        
        document.querySelectorAll('.chip-modal').forEach(chip => {
            chip.classList.remove('chip-selected');
        });
        
        const countElement = document.getElementById('selectedChipCount');
        if (countElement) {
            countElement.textContent = '0';
        }
        
        playSound('click');
    }
}

function closeExtraChipsModal() {
    const modal = document.getElementById('extraChipsModal');
    if (modal) {
        modal.style.display = 'none';
        tempSelectedModalChips = [];
        playSound('click');
    }
}


function confirmModalChipSelection() {
    if (tempSelectedModalChips.length === 0) {
        showAutoNotification('⚠️ Vui lòng chọn ít nhất 1 chip!');
        return;
    }
    
    const sortedChips = [...tempSelectedModalChips].sort((a, b) => a - b);
    
    document.querySelectorAll('.chip:not(.chip-modal):not(.chip-custom)').forEach(chip => {
        chip.classList.remove('chip-selected');
    });
    
    for (let i = 0; i < 5; i++) {
        const replaceableChip = document.getElementById(`replaceableChip${i + 1}`);
        if (!replaceableChip) continue;
        
        if (i < sortedChips.length) {
            const amount = sortedChips[i];
            
            let chipText = '';
            if (amount >= 1000000) {
                chipText = (amount / 1000000) + 'M';
            } else if (amount >= 1000) {
                chipText = (amount / 1000) + 'K';
            }
            
            const chipSpan = replaceableChip.querySelector('span');
            if (chipSpan) {
                chipSpan.textContent = chipText;
            }
            
            const chipClass = getChipClassName(amount);
            replaceableChip.className = 'chip ' + chipClass;
            replaceableChip.setAttribute('data-amount', amount);
            
            replaceableChip.onclick = function(e) {
                selectChip(e, amount);
            };
            
            // Thêm vòng tròn nếu chưa có
            if (!replaceableChip.querySelector('.chip-selection-ring')) {
                const ring = document.createElement('div');
                ring.className = 'chip-selection-ring';
                replaceableChip.appendChild(ring);
            }
            
            if (i === 0) {
                replaceableChip.classList.add('chip-selected');
                selectedChipAmount = amount;
            }
        }
    }
    
    closeExtraChipsModal();
    showAutoNotification(`✅ Đã sắp xếp ${sortedChips.length} chip từ nhỏ đến lớn`);
}

function getChipClassName(amount) {
    switch(amount) {
        case 10000: return 'chip-10k';
        case 20000: return 'chip-20k';
        case 30000: return 'chip-30k';
        case 50000: return 'chip-50k';
        case 100000: return 'chip-100k';
        case 200000: return 'chip-200k';
        case 500000: return 'chip-500k';
        case 1000000: return 'chip-1m';
        case 2000000: return 'chip-2m';
        case 3000000: return 'chip-3m';
        case 4000000: return 'chip-4m';
        case 5000000: return 'chip-5m';
        case 10000000: return 'chip-10m';
        default: return 'chip-custom';
    }
}

function selectBetType(type) {
    // ⛔ CHẶN TRIỆT ĐỂ: Kiểm tra 2 lớp để chặn đặt cược khi ngưng cửa
    if (!isBettingAllowed) {
        console.log('⛔ CHẶN: Đang ngưng cửa - Không cho đặt cược!');
        playSound('error');
        showAutoNotification('⏳ Đang ngưng cửa - Vui lòng chờ ván sau!');
        return;
    }
    
    // Kiểm tra xem có chip nào được chọn (phóng to) không
    const hasSelectedChip = document.querySelector('.chip.chip-selected');
    if (!hasSelectedChip || !selectedChipAmount) {
        playSound('error');
        showAutoNotification('⚠️ Vui lòng chọn chip trước khi đặt cược!');
        return;
    }
    
    console.log(`✅ Cho phép đặt cược: ${type} - ${selectedChipAmount.toLocaleString()}đ`);
    placeBet(selectedChipAmount, type);
}

function confirmBet() {
    // KIỂM TRA TỰ ĐỘNG: Chặn xác nhận cược nếu chưa mở
    if (!isBettingAllowed) {
        console.log('⛔ Chặn xác nhận cược - Chưa mở cửa');
        playSound('error');
        showAutoNotification('⏳ Chưa đến thời gian đặt cược!');
        return; // Không xác nhận - không cho phép queue bets
    }
    
    if (Object.keys(currentBets).length === 0) {
        playSound('error');
        showAutoNotification('Vui lòng chọn cửa đặt cược!');
        return;
    }
    
    playSound('click');
    showAutoNotification('✅ Cược của bạn đã được ghi nhận!');
}

function placeBet(amount, betType) {
    // KIỂM TRA TỰ ĐỘNG: Chặn request nếu chưa mở cược
    if (!isBettingAllowed) {
        console.log('⛔ Chặn request đặt cược - Chưa mở cửa');
        playSound('error');
        showAutoNotification('⏳ Chưa đến thời gian đặt cược!');
        return; // KHÔNG gửi request lên server - giảm băng thông
    }
    
    playSound('click');
    
    authFetch('/api/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            amount: amount,
            type: betType
        })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            if (!currentBets[betType]) {
                currentBets[betType] = 0;
            }
            currentBets[betType] += amount;
            updateBetDisplay();
            updateBalance(data.balance);
        } else {
            showAutoNotification(data.message || '❌ Đặt cược thất bại');
        }
    });
}


function updateBetDisplay() {
    const taiAmount = currentBets['Tài'] || 0;
    const xiuAmount = currentBets['Xỉu'] || 0;
    const chanAmount = currentBets['Chẵn'] || 0;
    const leAmount = currentBets['Lẻ'] || 0;
    
    const taiEl = document.getElementById('taiBetAmount');
    const xiuEl = document.getElementById('xiuBetAmount');
    const chanEl = document.getElementById('chanBetAmount');
    const leEl = document.getElementById('leBetAmount');
    
    taiEl.textContent = taiAmount.toLocaleString();
    xiuEl.textContent = xiuAmount.toLocaleString();
    chanEl.textContent = chanAmount.toLocaleString();
    leEl.textContent = leAmount.toLocaleString();
    
    taiEl.style.display = taiAmount > 0 ? 'block' : 'none';
    xiuEl.style.display = xiuAmount > 0 ? 'block' : 'none';
    chanEl.style.display = chanAmount > 0 ? 'block' : 'none';
    leEl.style.display = leAmount > 0 ? 'block' : 'none';
    
    const taiBox = document.querySelector('.tai-box');
    const xiuBox = document.querySelector('.xiu-box');
    const chanBox = document.querySelector('.chan-box-fixed') || document.querySelector('.chan-box');
    const leBox = document.querySelector('.le-box-fixed') || document.querySelector('.le-box');
    
    if (taiAmount > 0) taiBox.classList.add('selected'); else taiBox.classList.remove('selected');
    if (xiuAmount > 0) xiuBox.classList.add('selected'); else xiuBox.classList.remove('selected');
    if (chanAmount > 0) chanBox.classList.add('selected'); else chanBox.classList.remove('selected');
    if (leAmount > 0) leBox.classList.add('selected'); else leBox.classList.remove('selected');
    
    // Cập nhật hiển thị cho các nút số 4-17
    for (let i = 4; i <= 17; i++) {
        const numElement = document.getElementById(`num${i}BetAmount`);
        const numBox = document.querySelector(`.num-box[onclick*="'${i}'"]`);
        if (numElement) {
            const betAmount = currentBets[i.toString()] || 0;
            numElement.textContent = betAmount > 0 ? betAmount.toLocaleString() : '';
            numElement.style.display = betAmount > 0 ? 'block' : 'none';
            
            if (numBox) {
                if (betAmount > 0) {
                    numBox.classList.add('selected');
                } else {
                    numBox.classList.remove('selected');
                }
            }
        }
    }
    
    // Cập nhật hiển thị cho các mặt xúc xắc 1-6
    for (let i = 1; i <= 6; i++) {
        const diceAmount = currentBets[`dice${i}`] || 0;
        const diceAmountEl = document.getElementById(`dice${i}BetAmount`);
        const diceBtn = document.querySelector(`.dice-icon-btn.dice-${i}`);
        
        if (diceAmountEl) {
            // Khi có cược: hiển thị số tiền, không có cược: hiển thị tỷ lệ
            if (diceAmount > 0) {
                diceAmountEl.textContent = diceAmount.toLocaleString();
                diceAmountEl.style.background = '#ff6b00';
                diceAmountEl.style.color = '#fff';
                diceAmountEl.style.border = '1px solid #cc5500';
                diceAmountEl.style.boxShadow = '0 0 5px rgba(255, 107, 0, 0.6)';
            } else {
                diceAmountEl.textContent = '1:0,97';
                diceAmountEl.style.background = 'rgba(255, 255, 255, 0.9)';
                diceAmountEl.style.color = '#000';
                diceAmountEl.style.border = 'none';
                diceAmountEl.style.boxShadow = 'none';
            }
        }
        
        if (diceBtn) {
            if (diceAmount > 0) {
                diceBtn.classList.add('selected');
            } else {
                diceBtn.classList.remove('selected');
            }
        }
    }
    
    // Cập nhật hiển thị cho cược bảo 3 mặt giống nhau (triple1-triple6)
    for (let i = 1; i <= 6; i++) {
        const tripleAmount = currentBets[`triple${i}`] || 0;
        const tripleAmountEl = document.getElementById(`triple${i}BetAmount`);
        const tripleBox = document.querySelector(`.dice-triple-box[onclick*="triple${i}"]`);
        
        if (tripleAmountEl) {
            tripleAmountEl.textContent = tripleAmount > 0 ? tripleAmount.toLocaleString() : '';
            tripleAmountEl.style.display = tripleAmount > 0 ? 'block' : 'none';
        }
        
        if (tripleBox) {
            if (tripleAmount > 0) {
                tripleBox.classList.add('selected');
            } else {
                tripleBox.classList.remove('selected');
            }
        }
    }
    
    document.querySelectorAll('.bet-cell, .num-cell, .dice-cell, .num-box').forEach(cell => {
        cell.classList.remove('has-bet');
    });
    
    Object.keys(currentBets).forEach(betType => {
        if (currentBets[betType] > 0) {
            const cells = document.querySelectorAll('.bet-cell, .num-cell, .dice-cell, .num-box');
            cells.forEach(cell => {
                if (cell.textContent.includes(betType) || cell.onclick?.toString().includes(`'${betType}'`)) {
                    cell.classList.add('has-bet');
                }
            });
        }
    });
}

function clearBets() {
    // Nút chỉ để trang trí - không có chức năng
    return;
}

function handleDecorativeCancelClick() {
    // Nút hủy cược chỉ để trang trí - không có chức năng
    playSound('click');
}

function updateBalance(balance) {
    currentUser.balance = balance;
    document.getElementById('playerBalance').textContent = balance.toLocaleString();
    document.getElementById('playerBalanceInfo').textContent = balance.toLocaleString();
}

function toggleInfoPanel() {
    const panel = document.getElementById('infoPanel');
    if (panel.style.display === 'none' || panel.style.display === '') {
        panel.style.display = 'block';
    } else {
        panel.style.display = 'none';
    }
}

window.toggleInfoPanel = toggleInfoPanel;

function toggleMenu() {
    const menu = document.getElementById('sideMenu');
    if (menu) {
        menu.classList.toggle('open');
    }
}

function createDiceHTML(number) {
    if (!number) return '';
    
    const dotPositions = {
        1: ['center'],
        2: ['top-left', 'bottom-right'],
        3: ['top-left', 'center', 'bottom-right'],
        4: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
        5: ['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'],
        6: ['top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right']
    };
    
    const positions = dotPositions[number] || [];
    const dotColor = (number === 1 || number === 4) ? '#dc2626' : '#000';
    
    let dotsHTML = positions.map(pos => {
        let gridArea = '';
        if (pos === 'top-left') gridArea = '1 / 1';
        else if (pos === 'top-right') gridArea = '1 / 3';
        else if (pos === 'center') gridArea = '2 / 2';
        else if (pos === 'middle-left') gridArea = '2 / 1';
        else if (pos === 'middle-right') gridArea = '2 / 3';
        else if (pos === 'bottom-left') gridArea = '3 / 1';
        else if (pos === 'bottom-right') gridArea = '3 / 3';
        
        return `<div style="grid-area: ${gridArea}; width: 6px; height: 6px; background: ${dotColor}; border-radius: 50%; margin: auto; box-shadow: 0 1px 2px rgba(0,0,0,0.3);"></div>`;
    }).join('');
    
    return `
        <div style="width: 40px; height: 40px; background: linear-gradient(145deg, #f5fafb, #e8f4f8, #ddeef3); border: 1px solid rgba(200, 230, 240, 0.6); border-radius: 6px; box-shadow: 0 3px 0 #c8dde5, 0 4px 8px rgba(0,0,0,0.2), inset 0 2px 4px rgba(255,255,255,0.9), inset 0 -2px 4px rgba(0,0,0,0.08), 0 0 10px rgba(200, 230, 240, 0.4); display: inline-grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: 5px; gap: 2px; transform: translateY(-1px); vertical-align: middle;">
            ${dotsHTML}
        </div>
    `;
}

function showHistory() {
    authFetch(`/api/bets/${currentUser.id}`)
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById('playerHistory');
            container.innerHTML = '';
            
            if (data.bets.length === 0) {
                container.innerHTML = '<p style="color: #888;">Chưa có lịch sử</p>';
            } else {
                // Nhóm các cược theo ván (theo roundId)
                const completedBets = data.bets.filter(bet => bet.result && bet.status !== 'cancelled');
                const pendingBets = data.bets.filter(bet => !bet.result && bet.status !== 'cancelled');
                
                // Nhóm theo roundId (mã ván)
                const rounds = [];
                const roundMap = new Map();
                
                completedBets.forEach(bet => {
                    const roundId = bet.roundId || `legacy_${bet.timestamp.substring(0, 19)}`;
                    if (!roundMap.has(roundId)) {
                        roundMap.set(roundId, []);
                    }
                    roundMap.get(roundId).push(bet);
                });
                
                // Chuyển map thành array và sắp xếp theo roundId mới nhất
                roundMap.forEach((bets, roundId) => {
                    rounds.push({
                        roundId: roundId,
                        bets: bets,
                        timestamp: bets[0].roundTimestamp || bets[0].timestamp,
                        result: bets[0].result,
                        resultNumber: bets[0].resultNumber,
                        dice1: bets[0].dice1,
                        dice2: bets[0].dice2,
                        dice3: bets[0].dice3
                    });
                });
                
                // Sắp xếp theo timestamp - VÁN MỚI NHẤT LÊN ĐẦU
                rounds.sort((a, b) => {
                    const aTime = new Date(a.timestamp).getTime();
                    const bTime = new Date(b.timestamp).getTime();
                    return bTime - aTime; // MỚI NHẤT LÊN ĐẦU
                });
                
                // Bảng tỷ lệ
                const numberOdds = {
                    4: 30, 5: 18, 6: 14, 7: 12, 8: 8, 9: 6, 10: 6,
                    11: 6, 12: 6, 13: 8, 14: 12, 15: 14, 16: 18, 17: 30
                };
                
                // Hiển thị từng ván
                let currentBalance = currentUser.balance;
                
                rounds.forEach((round, index) => {
                    const div = document.createElement('div');
                    
                    // Thống kê cho ván này
                    const betStats = {};
                    let totalBet = 0;
                    let totalWin = 0;
                    let totalLose = 0;
                    
                    round.bets.forEach(bet => {
                        totalBet += bet.amount;
                        
                        if (!betStats[bet.type]) {
                            betStats[bet.type] = { count: 0, amount: 0 };
                        }
                        betStats[bet.type].count++;
                        betStats[bet.type].amount += bet.amount;
                        
                        if (bet.isRefund === true) {
                            // HOÀN TIỀN: không tính vào thắng/thua
                            // Không cộng vào totalWin hay totalLose
                        } else if (bet.won) {
                            let winAmount;
                            if (bet.type.startsWith('triple')) {
                                winAmount = Math.floor(bet.amount * 150 * 0.97 - bet.amount);
                            } else if (bet.type.startsWith('dice')) {
                                const diceMultiplier = bet.diceMultiplier || 1;
                                winAmount = Math.floor(bet.amount * diceMultiplier * 0.97);
                            } else if (!isNaN(bet.type)) {
                                const betNumber = parseInt(bet.type);
                                const multiplier = numberOdds[betNumber] || 1;
                                winAmount = Math.floor(bet.amount * multiplier * 0.97 - bet.amount);
                            } else {
                                winAmount = Math.floor(bet.amount * 0.97);
                            }
                            totalWin += winAmount;
                        } else {
                            totalLose += bet.amount;
                        }
                    });
                    
                    const netProfit = totalWin - totalLose;
                    const balanceAfterRound = currentBalance;
                    currentBalance -= netProfit;
                    const balanceBeforeRound = currentBalance;
                    
                    // Tạo danh sách chi tiết cược - hiển thị từng cược riêng lẻ
                    let betDetails = '';
                    round.bets.forEach(bet => {
                        let winLoseAmount = 0;
                        let displayText = '';
                        let color = '';
                        
                        if (bet.isRefund === true) {
                            // HOÀN TIỀN (BẢO TÀI/BẢO XỈU)
                            winLoseAmount = 0;
                            const baoTypeText = (bet.dice1 && bet.dice2 && bet.dice3 && bet.dice1 === bet.dice2 && bet.dice2 === bet.dice3) 
                                ? (bet.resultNumber <= 9 ? ' (BẢO XỈU)' : ' (BẢO TÀI)') 
                                : '';
                            displayText = `HOÀN TIỀN${baoTypeText} (0)`;
                            color = '#4ecdc4'; // Màu cyan cho hoàn tiền
                        } else if (bet.won) {
                            // Tính tiền thắng (chỉ tính lời, không tính vốn)
                            if (bet.type.startsWith('triple')) {
                                winLoseAmount = Math.floor(bet.amount * 150 * 0.97 - bet.amount);
                            } else if (bet.type.startsWith('dice')) {
                                const diceMultiplier = bet.diceMultiplier || 1;
                                winLoseAmount = Math.floor(bet.amount * diceMultiplier * 0.97);
                            } else if (!isNaN(bet.type)) {
                                const betNumber = parseInt(bet.type);
                                const multiplier = numberOdds[betNumber] || 1;
                                winLoseAmount = Math.floor(bet.amount * multiplier * 0.97 - bet.amount);
                            } else {
                                winLoseAmount = Math.floor(bet.amount * 0.97);
                            }
                            displayText = `Thắng +${winLoseAmount.toLocaleString()}`;
                            color = '#4ade80'; // Màu xanh lá
                        } else {
                            // Thua
                            winLoseAmount = bet.amount;
                            displayText = `Thua -${winLoseAmount.toLocaleString()}`;
                            color = '#ef4444'; // Màu đỏ
                        }
                        
                        // Hiển thị tên bet đẹp hơn với biểu tượng xúc xắc
                        let betTypeName = bet.type;
                        const diceIcons = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
                        
                        if (bet.type.startsWith('triple')) {
                            const tripleNum = bet.type.replace('triple', '');
                            betTypeName = `🎰 Bảo ${tripleNum}${tripleNum}${tripleNum}`;
                        } else if (bet.type.startsWith('dice')) {
                            const diceNum = bet.type.replace('dice', '');
                            const diceIcon = diceIcons[diceNum] || `🎲${diceNum}`;
                            
                            if (bet.won && bet.diceMultiplier) {
                                betTypeName = `${diceIcon} Mặt ${diceNum} (Trúng ${bet.diceMultiplier} mặt)`;
                            } else {
                                betTypeName = `${diceIcon} Mặt ${diceNum}`;
                            }
                        }
                        
                        betDetails += `<div style="margin: 3px 0; padding-left: 10px; color: #fff !important;">
                            • ${betTypeName} - Đặt ${bet.amount.toLocaleString()} VNĐ: <span style="color: ${color}; font-weight: bold;">${displayText} VNĐ</span>
                        </div>`;
                    });
                    
                    // Tạo thống kê tổng hợp
                    let statsHTML = '';
                    Object.keys(betStats).forEach(betType => {
                        const stat = betStats[betType];
                        let displayName = betType;
                        
                        if (betType === 'Tài') {
                            displayName = '📈 Tài';
                        } else if (betType === 'Xỉu') {
                            displayName = '📉 Xỉu';
                        } else if (betType.startsWith('triple')) {
                            const num = betType.replace('triple', '');
                            displayName = `🎰 Bảo ${num}${num}${num}`;
                        } else if (betType.startsWith('dice')) {
                            const num = betType.replace('dice', '');
                            const diceIcons = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
                            displayName = `${diceIcons[num] || '🎲'} Mặt ${num}`;
                        } else if (!isNaN(betType)) {
                            displayName = `🔢 Số ${betType}`;
                        }
                        
                        statsHTML += `<div style="margin: 2px 0; padding-left: 5px; color: #ffd700 !important; font-size: 13px;">
                            • ${displayName}: ${stat.count} lần - ${stat.amount.toLocaleString()} VNĐ
                        </div>`;
                    });
                    
                    const isWinRound = netProfit > 0;
                    const resultType = round.resultNumber >= 3 && round.resultNumber <= 10 ? 'Xỉu' : 'Tài';
                    
                    div.className = `history-item ${isWinRound ? 'win' : 'lose'}`;
                    div.style.cssText = `
                        background: ${isWinRound ? 'rgba(34, 197, 94, 0.2)' : 'rgba(239, 68, 68, 0.2)'};
                        border: 3px solid ${isWinRound ? '#22c55e' : '#ef4444'};
                        border-radius: 8px;
                        padding: 12px;
                        margin-bottom: 10px;
                    `;
                    
                    const displayRoundId = typeof round.roundId === 'number' ? round.roundId : (rounds.length - index);
                    
                    div.innerHTML = `
                        <div style="font-weight: bold; font-size: 18px; margin-bottom: 8px; color: ${isWinRound ? '#22c55e' : '#ef4444'} !important;">
                            🎲 Ván #${displayRoundId} - ${isWinRound ? '✅ THẮNG' : '❌ THUA'}
                        </div>
                        <div style="background: rgba(0,0,0,0.3); padding: 8px; border-radius: 5px; margin-bottom: 8px; color: #fff !important;">
                            <div style="font-weight: bold; margin-bottom: 5px; color: #fff !important;">📊 Thống kê cược:</div>
                            ${statsHTML}
                            <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.3);">
                                <div style="font-weight: bold; margin-bottom: 5px; color: #fff !important;">Chi tiết từng cược:</div>
                                ${betDetails}
                            </div>
                            <div style="margin-top: 5px; padding-top: 5px; border-top: 1px solid rgba(255,255,255,0.2); color: #fff !important;">
                                <strong style="color: #fff !important;">Tổng cược:</strong> ${totalBet.toLocaleString()} VNĐ
                            </div>
                        </div>
                        <div style="background: rgba(0,0,0,0.3); padding: 8px; border-radius: 5px; margin-bottom: 8px; color: #fff !important;">
                            <div style="color: #fff !important; margin-bottom: ${round.dice1 ? '8px' : '0'};"><strong style="color: #fff !important;">🎲 Kết quả ván:</strong> ${resultType} (${round.resultNumber} điểm)</div>
                            ${round.dice1 && round.dice2 && round.dice3 ? `
                            <div style="display: flex; gap: 8px; justify-content: center; align-items: center;">
                                ${createDiceHTML(round.dice1)}
                                ${createDiceHTML(round.dice2)}
                                ${createDiceHTML(round.dice3)}
                            </div>
                            ` : ''}
                        </div>
                        <div style="background: ${isWinRound ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}; padding: 12px; border-radius: 5px; border: 2px solid ${isWinRound ? '#22c55e' : '#ef4444'};">
                            <div style="color: ${isWinRound ? '#22c55e' : '#ef4444'} !important; font-weight: bold; font-size: 20px; text-align: center;">
                                ${isWinRound ? '✅ THẮNG: +' : '❌ THUA: -'}${Math.abs(netProfit).toLocaleString()} VNĐ
                            </div>
                            <div style="margin-top: 5px; padding-top: 5px; border-top: 1px solid rgba(255,255,255,0.2); font-size: 13px; color: #fff !important;">
                                <div style="color: #fff !important;">Số dư trước: ${balanceBeforeRound.toLocaleString()} VNĐ</div>
                                <div style="font-weight: bold; color: #fff !important;">Số dư sau: ${balanceAfterRound.toLocaleString()} VNĐ</div>
                            </div>
                        </div>
                        <div style="color: #888 !important; font-size: 12px; margin-top: 8px; text-align: right;">
                            ${new Date(round.timestamp).toLocaleString()}
                        </div>
                    `;
                    container.appendChild(div);
                });
                
                // Hiển thị cược đang chờ nếu có
                if (pendingBets.length > 0) {
                    const pendingDiv = document.createElement('div');
                    pendingDiv.style.cssText = `
                        background: rgba(234, 179, 8, 0.1);
                        border: 2px solid #eab308;
                        border-radius: 8px;
                        padding: 12px;
                        margin-bottom: 10px;
                    `;
                    pendingDiv.innerHTML = `
                        <div style="font-weight: bold; color: #eab308; margin-bottom: 5px;">
                            ⏳ Đang chờ kết quả (${pendingBets.length} cược)
                        </div>
                    `;
                    container.insertBefore(pendingDiv, container.firstChild);
                }
            }
            
            document.getElementById('historyModal').style.display = 'flex';
            toggleMenu();
        });
}

function closeHistory() {
    document.getElementById('historyModal').style.display = 'none';
}

function backupHistory() {
    if (!currentUser) {
        showAutoNotification('Vui lòng đăng nhập trước!');
        return;
    }
    
    // Tải lại lịch sử đầy đủ
    console.log('🔄 Đang tải lại lịch sử đầy đủ...');
    showHistory();
}

function logout() {
    stopCustomAudio();
    currentUser = null;
    document.getElementById('gamePanel').style.display = 'none';
    document.getElementById('loginModal').style.display = 'flex';
}

function playSound(type) {
    const audio = new Audio();
    if (type === 'click') {
        audio.src = 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBTGH0fPTgjMGHm7A7+OZUQ0PVKzn77BdGAk+ltryy3csBSp+zPLajTcIDl+y6+qnWBIMTKXi8LxrJAU2jdXzzH0vBSJ1xe/glFENEFWs5/CvYBoJPJPY88p5LAUqfsvy2Ys4CA5fsuv';
    } else if (type === 'win') {
        audio.src = 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBTGH0fPTgjMGHm7A7+OZUQ0PVKzn77BdGAk+ltryy3csBSp+zPLajTcIDl+y6+qnWBIMTKXi8LxrJAU2jdXzzH0vBSJ1xe/glFENEFWs5/CvYBoJPJPY88p5LAUqfsvy2Ys4CA5fsuv';
    } else if (type === 'lose') {
        audio.src = 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBTGH0fPTgjMGHm7A7+OZUQ0PVKzn77BdGAk+ltryy3csBSp+zPLajTcIDl+y6+qnWBIMTKXi8LxrJAU2jdXzzH0vBSJ1xe/glFENEFWs5/CvYBoJPJPY88p5LAUqfsvy2Ys4CA5fsuv';
    }
    audio.play().catch(() => {});
}

let isVideoActive = false;
let playerFrameCount = 0;
let playerStartTime = 0;
let playerCanvas = null;
let playerCtx = null;
let currentFrameId = 0;

function initPlayerCanvas() {
    if (playerCanvas) return;
    
    const videoSection = document.querySelector('.video-section-fullscreen');
    if (!videoSection) {
        console.error('❌ Video section not found');
        return;
    }
    
    playerCanvas = document.createElement('canvas');
    playerCanvas.id = 'playerCanvas';
    playerCanvas.style.display = 'none';
    playerCanvas.style.position = 'absolute';
    playerCanvas.style.top = '0';
    playerCanvas.style.left = '0';
    playerCanvas.style.width = '100%';
    playerCanvas.style.height = '100%';
    playerCanvas.style.maxWidth = '100%';
    playerCanvas.style.maxHeight = '100%';
    playerCanvas.style.imageRendering = 'auto';
    playerCanvas.style.willChange = 'contents';
    playerCanvas.style.backfaceVisibility = 'hidden';
    playerCanvas.style.zIndex = '1';
    
    playerCtx = playerCanvas.getContext('2d', {
        alpha: false,
        desynchronized: true,
        willReadFrequently: false
    });
    
    videoSection.appendChild(playerCanvas);
    
    console.log('✅ Player canvas initialized');
}

let lastCanvasWidth = 0;
let lastCanvasHeight = 0;
let frozenRightFrame = null;
let isPlayerFrozen = false;
let lastLiveFrame = null;
let unfreezeTimeout = null;
let freezePixelPosition = 800; // Vị trí pixel chia màn hình (mặc định 800px = toàn bộ video chạy)
let freezePixelTopPosition = 800; // Vị trí pixel chia màn hình TRÊN (mặc định 800px = toàn bộ video chạy)

function renderPlayerFrame(frameData) {
    const frameId = ++currentFrameId;
    const img = new Image();
    
    img.onload = () => {
        if (frameId !== currentFrameId) return;
        
        if (!playerCanvas) {
            initPlayerCanvas();
        }
        
        if (lastCanvasWidth !== img.width || lastCanvasHeight !== img.height) {
            playerCanvas.width = img.width;
            playerCanvas.height = img.height;
            lastCanvasWidth = img.width;
            lastCanvasHeight = img.height;
            console.log(`📐 Canvas: ${img.width}x${img.height}`);
        }
        
        playerCtx.imageSmoothingEnabled = false;
        
        if (isPlayerFrozen && frozenRightFrame) {
            // Tính tỷ lệ % dựa trên slider (0-800px)
            // freezePixelPosition = 0 → 0%, freezePixelPosition = 800 → 100%
            const freezePercentage = (freezePixelPosition / 800) * 100;
            
            // Áp dụng tỷ lệ % vào width thực tế của canvas
            const freezeStartX = Math.floor((img.width * freezePercentage) / 100);
            const freezeWidth = img.width - freezeStartX;
            
            // Log debug mỗi 30 frame
            if (playerFrameCount % 30 === 0) {
                console.log(`🎬 FREEZE ACTIVE: pixel=${freezePixelPosition}px (${freezePercentage.toFixed(1)}%), startX=${freezeStartX}, freezeWidth=${freezeWidth}`);
            }
            
            // Vẽ phần bên TRÁI (vẫn chạy video bình thường)
            if (freezeStartX > 0) {
                playerCtx.drawImage(img, 0, 0, freezeStartX, img.height, 0, 0, freezeStartX, img.height);
            }
            
            // Vẽ phần bên PHẢI (đứng hình - sử dụng frozen frame)
            if (freezeWidth > 0) {
                playerCtx.drawImage(frozenRightFrame, freezeStartX, 0, freezeWidth, frozenRightFrame.height, freezeStartX, 0, freezeWidth, img.height);
            }
        } else {
            // Vẽ toàn bộ màn hình bình thường
            playerCtx.drawImage(img, 0, 0);
        }
        
        lastLiveFrame = img;
        
        playerFrameCount++;
        if (playerFrameCount % 90 === 0) {
            const elapsed = (performance.now() - playerStartTime) / 1000;
            const fps = (playerFrameCount / elapsed).toFixed(1);
            console.log(`📊 ZERO LATENCY FPS: ${fps}`);
        }
    };
    
    img.onerror = () => {
        if (frameId === currentFrameId) {
            console.error('Failed to load player frame');
        }
    };
    
    img.src = frameData;
}

socket.on('cameraStream', (data) => {
    const placeholder = document.getElementById('videoPlaceholder');
    const liveIndicator = document.getElementById('liveIndicator');
    const muteBtn = document.getElementById('videoMuteBtn');
    
    if (data && data.frame) {
        if (!isVideoActive) {
            isVideoActive = true;
            
            if (muteBtn) {
                muteBtn.style.display = 'flex';
                const isMuted = localStorage.getItem('autoPlayAudio') !== 'true';
                updateMuteButton(isMuted);
            }
            
            if (!playerCanvas) {
                initPlayerCanvas();
            }
            
            playerCanvas.style.display = 'block';
            placeholder.style.display = 'none';
            placeholder.innerHTML = '<p>📹 Chờ camera...</p>';
            
            if (liveIndicator) {
                liveIndicator.style.display = 'flex';
            }
            
            if (muteBtn) {
                muteBtn.style.display = 'flex';
                const audioEnabled = localStorage.getItem('autoPlayAudio') === 'true';
                muteBtn.textContent = audioEnabled ? '🔊' : '🔇';
            }
            
            playerStartTime = performance.now();
            playerFrameCount = 0;
            console.log('✅ SMOOTH CANVAS MODE - Hardware accelerated rendering!');
            
            initAudioSettings();
            
            // ✅ ĐỒNG BỘ ÂM THANH: Chỉ phát custom audio nếu KHÔNG có video audio đang chạy
            if (!isVideoAudioActive) {
                console.log('🔊 Phát custom audio (không có video audio)');
                playCustomAudio();
            } else {
                console.log('⏭️ Bỏ qua custom audio vì video audio đang phát');
            }
        }
        
        if (data.isVideoFile) {
            playerCanvas.classList.add('video-file-mode');
        } else {
            playerCanvas.classList.remove('video-file-mode');
        }
        
        renderPlayerFrame(data.frame);
    }
});

socket.on('cameraStop', () => {
    console.log('🛑 RECEIVED cameraStop event from server');
    stopCustomAudio();
    stopVideoFileAudio();
    const placeholder = document.getElementById('videoPlaceholder');
    const liveIndicator = document.getElementById('liveIndicator');
    const muteBtn = document.getElementById('videoMuteBtn');
    
    isVideoActive = false;
    currentFrameId = 0;
    
    if (muteBtn) {
        muteBtn.style.display = 'none';
    }
    
    if (playerCanvas) {
        playerCanvas.style.display = 'none';
    }
    
    placeholder.style.display = 'flex';
    placeholder.innerHTML = '<p>📡 Trang mạng trực tiếp bị gián đoạn<br>xin vui lòng chờ<span class="blinking-dots">...</span></p>';
    
    if (liveIndicator) {
        liveIndicator.style.display = 'none';
    }
    
    console.log('⏸️ Video stream stopped - placeholder displayed');
});

let videoAudioElement = null;

socket.on('videoStarted', (data) => {
    console.log('🔊🔊🔊 PLAYER RECEIVED videoStarted event!', data);
    
    // ✅ TẰT MUTE NGAY KHI MỞ TRANG (chế độ tự động bật âm thanh)
    let audioEnabled = localStorage.getItem('autoPlayAudio');
    if (audioEnabled === null) {
        // Lần đầu tiên mở trang - tự động bật âm thanh
        localStorage.setItem('autoPlayAudio', 'true');
        audioEnabled = 'true';
        console.log('🎵 Lần đầu mở trang - TỰ ĐỘNG BẬT ÂM THANH');
    }
    
    audioEnabled = audioEnabled === 'true';
    console.log('📻 Audio setting in localStorage:', audioEnabled);
    
    if (!audioEnabled) {
        console.log('🔇 Âm thanh đã tắt, không phát âm thanh video - Bấm nút 🔊 để bật!');
        return;
    }
    
    // ✅ ĐỒNG BỘ ÂM THANH: Tắt custom audio và set flag TRƯỚC khi phát video audio
    console.log('🔄 Đang chuyển từ custom audio sang video file audio...');
    stopCustomAudio();
    isVideoAudioActive = true; // ✅ Set flag TRƯỚC khi async play()
    
    if (!videoAudioElement) {
        videoAudioElement = document.createElement('video');
        videoAudioElement.style.display = 'none';
        videoAudioElement.crossOrigin = 'anonymous';
        document.body.appendChild(videoAudioElement);
        console.log('✅ Created hidden video element for audio playback');
    }
    
    console.log('📹 Setting video source:', data.videoUrl);
    
    let url = data.videoUrl;
    let isHLS = false;
    
    // Xác định kiểu video
    if (data.isDirectStream || data.isCloudflareStream) {
        isHLS = true;
        console.log('🎬 Phát stream (LVPR/HLS) - sử dụng HLS.js');
    }
    
    // Sử dụng HLS.js cho streaming
    if (isHLS && typeof Hls !== 'undefined' && Hls.isSupported()) {
        console.log('🎬 Sử dụng HLS.js để phát stream');
        if (window.hlsInstanceAudio) {
            window.hlsInstanceAudio.destroy();
        }
        const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            crossOrigin: 'anonymous'
        });
        window.hlsInstanceAudio = hls;
        hls.loadSource(url);
        hls.attachMedia(videoAudioElement);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
            videoAudioElement.currentTime = data.currentTime || 0;
            videoAudioElement.loop = true;
            videoAudioElement.muted = false;
            videoAudioElement.volume = 1.0;
            videoAudioElement.play().then(() => {
                console.log('🔊🔊🔊 SUCCESS! HLS audio is NOW PLAYING!');
                updateMuteButton(false);
            }).catch(err => {
                console.error('❌ HLS play error:', err);
                isVideoAudioActive = false;
            });
        });
    } else {
        // Fallback: Set src directly
        videoAudioElement.src = url;
        videoAudioElement.currentTime = data.currentTime || 0;
        videoAudioElement.loop = true;
        videoAudioElement.muted = false;
        videoAudioElement.volume = 1.0;
        
        console.log('▶️ Attempting to play video audio...');
        videoAudioElement.play().then(() => {
            console.log('🔊🔊🔊 SUCCESS! Video audio is NOW PLAYING!');
            console.log('🔊 Volume:', videoAudioElement.volume);
            console.log('🔊 Muted:', videoAudioElement.muted);
            console.log('✅ ĐỒNG BỘ: Chỉ video audio đang phát, custom audio đã tắt');
            updateMuteButton(false);
        }).catch(err => {
            console.error('❌ FAILED to play audio:', err);
            console.log('💡 Lỗi autoplay - User cần BẤT NÚT 🔊 để phát âm thanh!');
            isVideoAudioActive = false; // ✅ Clear flag nếu play() thất bại
        });
    }
});

socket.on('videoStopped', () => {
    console.log('🔇 Received videoStopped signal');
    isVideoAudioActive = false; // ✅ Clear flag khi stop video
    stopVideoFileAudio();
});

// 🔄 NHẬN ĐỒNG BỘ THỜI GIAN VIDEO TỪ ADMIN
socket.on('videoTimeSync', (data) => {
    if (videoAudioElement && data.currentTime !== undefined) {
        const oldTime = videoAudioElement.currentTime;
        videoAudioElement.currentTime = data.currentTime;
        console.log(`🔄 Đồng bộ âm thanh: ${oldTime.toFixed(2)}s → ${data.currentTime.toFixed(2)}s`);
    }
});

function stopVideoFileAudio() {
    if (videoAudioElement) {
        videoAudioElement.pause();
        // ❌ KHÔNG RESET currentTime - giữ nguyên vị trí để tiếp tục khi bật lại
        console.log('⏸️ Video file audio paused (keeping currentTime)');
    }
}

function dataURLToBlob(dataURL) {
    const parts = dataURL.split(',');
    const byteString = atob(parts[1]);
    const mimeString = parts[0].split(':')[1].split(';')[0];
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) {
        ia[i] = byteString.charCodeAt(i);
    }
    return new Blob([ab], { type: mimeString });
}

socket.on('balanceUpdate', (data) => {
    if (data.userId === currentUser.id) {
        updateBalance(data.balance);
    }
});

socket.on('adminDiceSelected', (data) => {
    console.log('🎲 Admin chọn xúc xắc:', data);
    
    if (data.dice1 !== null && data.dice2 !== null && data.dice3 !== null) {
        updateDiceResultDisplay(data.dice1, data.dice2, data.dice3);
        
        const total = data.dice1 + data.dice2 + data.dice3;
        const resultType = total >= 3 && total <= 10 ? 'XỈU' : 'TÀI';
        const parity = total % 2 === 0 ? 'CHẴN' : 'LẺ';
        
        console.log(`📊 Kết quả: ${data.dice1}-${data.dice2}-${data.dice3} = ${total} (${resultType} - ${parity})`);
        
        const isBao = data.dice1 === data.dice2 && data.dice2 === data.dice3;
        if (isBao) {
            const isBaoXiu = total <= 9;
            const isBaoTai = total >= 12;
            if (isBaoXiu || isBaoTai) {
                showBaoIndicator(data.dice1, isBaoXiu, isBaoTai);
            }
        }
    } else if (data.dice1 === null && data.dice2 === null && data.dice3 === null) {
        const diceResultDisplay = document.getElementById('diceResultDisplay');
        if (diceResultDisplay) {
            diceResultDisplay.style.display = 'none';
        }
        const baoIndicator = document.getElementById('baoIndicator');
        if (baoIndicator) {
            baoIndicator.style.display = 'none';
        }
    }
});

socket.on('allBetsCancelled', () => {
    const totalRefund = Object.values(currentBets).reduce((sum, amount) => sum + amount, 0);
    
    if (totalRefund > 0) {
        showRefundNotification(totalRefund);
    }
    
    currentBets = {};
    updateBetDisplay();
    selectedBetType = null;
});

function showRefundNotification(amount) {
    const notification = document.createElement('div');
    notification.className = 'refund-notification';
    notification.innerHTML = `💰 HOÀN TIỀN: ${amount.toLocaleString()} VNĐ`;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.remove();
    }, 3000);
}

function showAutoHideNotification(message) {
    const notification = document.createElement('div');
    notification.className = 'auto-hide-notification';
    notification.innerHTML = message;
    notification.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        color: white;
        padding: 20px 40px;
        border-radius: 15px;
        font-size: 18px;
        font-weight: bold;
        z-index: 10000;
        box-shadow: 0 8px 32px rgba(0,0,0,0.3);
        text-align: center;
        animation: slideIn 0.3s ease-out;
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease-in';
        setTimeout(() => {
            notification.remove();
        }, 300);
    }, 2000);
}

let bettingStatusTimeout = null;

// ====== TIMING COORDINATOR FOR BETTING UI ======
function lockBettingUI(source) {
    console.log(`🔒 [${source}] Khóa tất cả nút đặt cược`);
    isBettingAllowed = false;
    
    const allBetCells = document.querySelectorAll('.bet-cell, .num-cell, .dice-cell, .num-box, .tai-box, .xiu-box, .chan-box-fixed, .le-box-fixed, .dice-icon-btn, .dice-triple-box');
    const allChips = document.querySelectorAll('.chip');
    const actionButtons = document.querySelectorAll('.bet-action-btn, .cancel-action-btn');
    
    allBetCells.forEach(cell => {
        cell.classList.remove('betting-active');
        cell.classList.add('betting-disabled');
        cell.style.pointerEvents = 'none';
        cell.style.opacity = '0.3';
        cell.style.filter = 'grayscale(100%)';
    });
    
    // CHIP KHÔNG BỊ KHÓA - vẫn hoạt động bình thường khi ngưng cược
    // allChips.forEach(chip => {
    //     chip.classList.remove('betting-active');
    //     chip.classList.add('betting-disabled');
    //     chip.classList.remove('chip-selected');
    //     chip.style.pointerEvents = 'none';
    //     chip.style.opacity = '0.3';
    //     chip.style.filter = 'grayscale(100%)';
    // });
    
    actionButtons.forEach(btn => {
        btn.classList.remove('betting-active');
        btn.classList.add('betting-disabled');
        btn.style.pointerEvents = 'none';
        btn.style.opacity = '0.3';
        btn.style.filter = 'grayscale(100%)';
        if (btn.tagName === 'BUTTON') {
            btn.disabled = true;
        }
    });
}

function unlockBettingUI(source) {
    console.log(`🔓 [${source}] Mở khóa tất cả nút đặt cược`);
    isBettingAllowed = true;
    
    const allBetCells = document.querySelectorAll('.bet-cell, .num-cell, .dice-cell, .num-box, .tai-box, .xiu-box, .chan-box-fixed, .le-box-fixed, .dice-icon-btn, .dice-triple-box');
    const allChips = document.querySelectorAll('.chip');
    const actionButtons = document.querySelectorAll('.bet-action-btn, .cancel-action-btn');
    
    allBetCells.forEach(cell => {
        cell.classList.add('betting-active');
        cell.classList.remove('betting-disabled');
        cell.style.pointerEvents = 'auto';
        cell.style.opacity = '1';
        cell.style.filter = 'none';
    });
    
    allChips.forEach(chip => {
        chip.classList.add('betting-active');
        chip.classList.remove('betting-disabled');
        chip.style.pointerEvents = 'auto';
        chip.style.opacity = '1';
        chip.style.filter = 'none';
    });
    
    actionButtons.forEach(btn => {
        btn.classList.add('betting-active');
        btn.classList.remove('betting-disabled');
        btn.style.pointerEvents = 'auto';
        btn.style.opacity = '1';
        btn.style.filter = 'none';
        if (btn.tagName === 'BUTTON') {
            btn.disabled = false;
        }
    });
    
    // KHÔNG auto-select chip nữa vì chip được chọn sẽ bay lên giữa màn hình
    // Người chơi tự chọn chip khi cần
}

function schedulePreCloseLock() {
    // Clear timer cũ
    if (preCloseLockTimer) {
        clearTimeout(preCloseLockTimer);
        preCloseLockTimer = null;
    }
    
    if (!expectedCloseAtTimestamp) {
        console.log('⚠️ [PRE-CLOSE] Không có expectedCloseAtTimestamp');
        return;
    }
    
    const now = Date.now();
    const timeUntilPreClose = expectedCloseAtTimestamp - now - 1000; // Trước 1 giây
    
    if (timeUntilPreClose <= 0) {
        console.log('⚠️ [PRE-CLOSE] Thời điểm đã qua, khóa ngay');
        lockBettingUI('PRE-CLOSE-IMMEDIATE');
        return;
    }
    
    console.log(`📅 [PRE-CLOSE] Schedule khóa sau ${(timeUntilPreClose / 1000).toFixed(1)}s (trước ngưng cửa 1s)`);
    
    preCloseLockTimer = setTimeout(() => {
        console.log('🔒 [PRE-CLOSE] Tự động khóa TRƯỚC 1 GIÂY khi ngưng cửa');
        lockBettingUI('PRE-CLOSE');
    }, timeUntilPreClose);
}

socket.on('bettingPhase', (data) => {
    console.log('🎲 BETTING PHASE EVENT RECEIVED:', data);
    console.log('🎲 isBetting:', data.isBetting);
    console.log('🎲 expectedCloseAtTimestamp:', data.expectedCloseAtTimestamp);
    
    isBettingAllowed = data.isBetting;
    expectedCloseAtTimestamp = data.expectedCloseAtTimestamp || null;
    const allBetCells = document.querySelectorAll('.bet-cell, .num-cell, .dice-cell, .num-box, .tai-box, .xiu-box, .chan-box-fixed, .le-box-fixed, .dice-icon-btn, .dice-triple-box');
    const allChips = document.querySelectorAll('.chip');
    const actionButtons = document.querySelectorAll('.bet-action-btn, .cancel-action-btn');
    const bettingStatusTopRight = document.getElementById('bettingStatusTopRight');
    const bettingStatus = document.getElementById('bettingStatus');
    
    if (bettingStatusTimeout) {
        clearTimeout(bettingStatusTimeout);
        bettingStatusTimeout = null;
    }
    
    // Clear autoLockTimer khi nhận event mới
    if (autoLockTimer) {
        clearTimeout(autoLockTimer);
        autoLockTimer = null;
    }
    
    // Clear autoUnlockAfterResultTimer khi nhận event mới
    if (autoUnlockAfterResultTimer) {
        clearTimeout(autoUnlockAfterResultTimer);
        autoUnlockAfterResultTimer = null;
    }
    
    if (!data.isBetting) {
        isPlayerFrozen = true;
        if (lastLiveFrame) {
            frozenRightFrame = lastLiveFrame;
            console.log(`❄️ Đã lưu frame đứng hình - Vị trí chia: ${freezePixelPosition}px từ trái`);
        }
        
        if (unfreezeTimeout) {
            clearTimeout(unfreezeTimeout);
        }
        
        unfreezeTimeout = setTimeout(() => {
            isPlayerFrozen = false;
            frozenRightFrame = null;
            console.log('⏰ Đã hết 6 giây - Tự động thả ra, video chạy bình thường');
            
            // Yêu cầu đồng bộ lại video (phát lại từ vị trí hiện tại)
            socket.emit('requestVideoTimeSync');
            console.log('🔄 Đã gửi yêu cầu đồng bộ video sau 6 giây đứng hình');
        }, 6000);
        
    } else {
        if (unfreezeTimeout) {
            clearTimeout(unfreezeTimeout);
            unfreezeTimeout = null;
        }
        isPlayerFrozen = false;
        frozenRightFrame = null;
        console.log('✅ Đã xóa frame đứng hình - Video chạy bình thường');
    }
    
    if (data.isBetting) {
        // ✅ KHÔNG XÓA currentBets khi mở cửa - giữ nguyên bets đã đặt
        // currentBets = {}; // <-- BUG: Xóa dòng này để không xóa tiền cược đã đặt
        isLocked = false;
        // Cập nhật hiển thị để refresh UI (không xóa bets)
        updateBetDisplay();
        selectedBetType = null;
        
        // COORDINATOR: Mở khóa bởi server
        unlockBettingUI('SERVER');
        
        // COORDINATOR: Schedule pre-close lock với timestamp mới
        schedulePreCloseLock();
        
        // Hiển thị "NHẬN CƯỢC" với hiệu ứng ánh kim trong 5 giây rồi ẩn
        if (bettingStatusTopRight) {
            bettingStatusTopRight.style.display = 'block';
            console.log('✅ Đang hiển thị NHẬN CƯỢC với hiệu ứng ánh kim');
        }
        
        if (bettingStatus) {
            bettingStatus.textContent = 'NHẬN CƯỢC';
            bettingStatus.className = 'golden-betting-status';
            console.log('✅ Set text NHẬN CƯỢC với class golden-betting-status');
        }
        
        // Tự động ẩn sau 5 giây
        bettingStatusTimeout = setTimeout(() => {
            if (bettingStatusTopRight) {
                bettingStatusTopRight.style.display = 'none';
                console.log('⏱️ Đã ẩn NHẬN CƯỢC sau 5 giây');
            }
        }, 5000);
        
    } else {
        // ✅ KHÔNG XÓA currentBets khi ngưng cửa - giữ nguyên để hiển thị tiền đã đặt
        // CHỈ XÓA KHI CÔNG BỐ KẾT QUẢ VÀ TÍNH TIỀN XONG (ở socket resultAnnounced)
        console.log('⏸️ Ngưng cược - Giữ nguyên số tiền đã đặt để hiển thị');
        
        // COORDINATOR: Khóa bởi server
        lockBettingUI('SERVER');
        
        // Hiển thị "NGƯNG CƯỢC" với hiệu ứng ánh kim trong 5 giây rồi ẩn
        if (bettingStatusTopRight) {
            bettingStatusTopRight.style.display = 'block';
            console.log('✅ Đang hiển thị NGƯNG CƯỢC với hiệu ứng ánh kim');
        }
        
        if (bettingStatus) {
            bettingStatus.textContent = 'NGƯNG CƯỢC';
            bettingStatus.className = 'golden-betting-status';
            console.log('✅ Set text NGƯNG CƯỢC với class golden-betting-status');
        }
        
        // Tự động ẩn sau 5 giây
        bettingStatusTimeout = setTimeout(() => {
            if (bettingStatusTopRight) {
                bettingStatusTopRight.style.display = 'none';
                console.log('⏱️ Đã ẩn NGƯNG CƯỢC sau 5 giây');
            }
        }, 5000);
    }
});

socket.on('bettingMessage', (data) => {
    const messageDiv = document.getElementById('bettingMessage');
    if (data.message) {
        messageDiv.textContent = data.message;
        messageDiv.style.display = 'block';
    } else {
        messageDiv.style.display = 'none';
    }
});


socket.on('updateFreezePixel', (data) => {
    if (data && data.pixel !== undefined) {
        freezePixelPosition = data.pixel;
        const percentage = ((freezePixelPosition / 800) * 100).toFixed(1);
        console.log(`📸 Nhận cập nhật vị trí đứng hình từ Admin: ${freezePixelPosition}px (${percentage}%)`);
    }
});

socket.on('updateFreezePixelTop', (data) => {
    if (data && data.pixel !== undefined) {
        freezePixelTopPosition = data.pixel;
        const percentage = ((freezePixelTopPosition / 800) * 100).toFixed(1);
        console.log(`📸 Nhận cập nhật vị trí đứng hình VIDEO TRÊN từ Admin: ${freezePixelTopPosition}px (${percentage}%)`);
    }
});

// 🎬 ADMIN GỬI LỆNH ĐỨNG HÌNH VIDEO KHI CHỌN KẾT QUẢ
socket.on('freezePlayerVideo', (data) => {
    if (data && data.freeze) {
        isPlayerFrozen = true;
        if (lastLiveFrame) {
            frozenRightFrame = lastLiveFrame;
            console.log(`🎬 ADMIN CHỌN - Đã đứng hình video ngay lập tức!`);
        }
        
        // Clear timeout cũ nếu có
        if (unfreezeTimeout) {
            clearTimeout(unfreezeTimeout);
        }
        
        // Tự động thả sau 6 giây
        unfreezeTimeout = setTimeout(() => {
            isPlayerFrozen = false;
            frozenRightFrame = null;
            console.log('⏰ Đã hết 6 giây - Tự động thả ra, video chạy bình thường');
            
            // Yêu cầu đồng bộ lại video
            socket.emit('requestVideoTimeSync');
            console.log('🔄 Đã gửi yêu cầu đồng bộ video sau 6 giây đứng hình');
        }, 6000);
    } else {
        // Thả đứng hình
        if (unfreezeTimeout) {
            clearTimeout(unfreezeTimeout);
            unfreezeTimeout = null;
        }
        isPlayerFrozen = false;
        frozenRightFrame = null;
        console.log('✅ Admin thả đứng hình - Video chạy bình thường');
    }
});

let overlayDragging = false;
let overlayStartX = 0;
let overlayStartY = 0;
let overlayCurrentTop = 65;
let overlayCurrentRight = 8;
let overlayInitialized = false;

function loadOverlayPosition(element) {
    const savedPos = localStorage.getItem('timerOverlayPosition');
    if (savedPos) {
        try {
            const pos = JSON.parse(savedPos);
            if (pos.x !== undefined || pos.y !== undefined) {
                localStorage.removeItem('timerOverlayPosition');
                overlayCurrentTop = 65;
                overlayCurrentRight = 8;
            } else if (pos.top !== undefined && pos.right !== undefined) {
                overlayCurrentTop = pos.top;
                overlayCurrentRight = pos.right;
            }
        } catch (e) {
            overlayCurrentTop = 65;
            overlayCurrentRight = 8;
        }
    }
    return true;
}

function saveOverlayPosition() {
    localStorage.setItem('timerOverlayPosition', JSON.stringify({
        top: overlayCurrentTop,
        right: overlayCurrentRight
    }));
}

socket.on('overlayUpdate', (data) => {
    const overlay = document.getElementById('playerTimerOverlay');
    const message = document.getElementById('playerOverlayMessage');
    const countdown = document.getElementById('playerOverlayCountdown');
    
    if (data.show) {
        overlay.style.display = 'flex';
        overlay.style.opacity = '1';
        message.textContent = data.message;
        countdown.textContent = data.countdown;
        
        if (data.closed) {
            overlay.classList.add('closed');
        } else {
            overlay.classList.remove('closed');
        }
        
        if (!overlay.hasAttribute('data-drag-enabled')) {
            overlay.setAttribute('data-drag-enabled', 'true');
            
            if (!overlayInitialized) {
                if (loadOverlayPosition(overlay)) {
                    overlay.style.transform = 'none';
                    overlay.style.left = 'auto';
                    overlay.style.right = overlayCurrentRight + 'px';
                    overlay.style.top = overlayCurrentTop + 'px';
                }
                overlayInitialized = true;
            }
            
            setupDraggable(overlay);
        }
    } else {
        overlay.style.display = 'none';
        overlay.classList.remove('closed');
    }
});

function setupDraggable(element) {
    let isDragging = false;
    
    const handleStart = (clientX, clientY) => {
        isDragging = true;
        overlayDragging = true;
        
        const rect = element.getBoundingClientRect();
        overlayCurrentTop = rect.top;
        overlayCurrentRight = window.innerWidth - rect.right;
        
        element.style.transform = 'none';
        element.style.left = 'auto';
        element.style.right = overlayCurrentRight + 'px';
        element.style.top = overlayCurrentTop + 'px';
        
        overlayStartX = clientX;
        overlayStartY = clientY;
        element.style.cursor = 'grabbing';
    };
    
    const handleMove = (clientX, clientY) => {
        if (overlayDragging && isDragging) {
            const deltaX = clientX - overlayStartX;
            const deltaY = clientY - overlayStartY;
            
            overlayCurrentRight -= deltaX;
            overlayCurrentTop += deltaY;
            
            const maxRight = window.innerWidth - element.offsetWidth;
            const maxBottom = window.innerHeight - element.offsetHeight;
            overlayCurrentRight = Math.max(-maxRight, Math.min(overlayCurrentRight, window.innerWidth - 50));
            overlayCurrentTop = Math.max(0, Math.min(overlayCurrentTop, maxBottom));
            
            element.style.right = overlayCurrentRight + 'px';
            element.style.top = overlayCurrentTop + 'px';
            
            overlayStartX = clientX;
            overlayStartY = clientY;
        }
    };
    
    const handleEnd = () => {
        if (isDragging) {
            overlayDragging = false;
            isDragging = false;
            element.style.cursor = 'move';
            saveOverlayPosition();
        }
    };
    
    element.addEventListener('touchstart', function(e) {
        e.preventDefault();
        handleStart(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: false });
    
    element.addEventListener('mousedown', function(e) {
        e.preventDefault();
        handleStart(e.clientX, e.clientY);
    });
    
    document.addEventListener('touchmove', function(e) {
        if (overlayDragging && isDragging) {
            e.preventDefault();
            handleMove(e.touches[0].clientX, e.touches[0].clientY);
        }
    }, { passive: false });
    
    document.addEventListener('mousemove', function(e) {
        if (overlayDragging && isDragging) {
            e.preventDefault();
            handleMove(e.clientX, e.clientY);
        }
    });
    
    document.addEventListener('touchend', handleEnd);
    document.addEventListener('mouseup', handleEnd);
}

socket.on('roadmapReset', (data) => {
    console.log('🔄 Nhận tín hiệu reset roadmap từ admin');
    roadmapHistory = [];
    renderRoadmap();
});

socket.on('gameResult', (data) => {
    console.log('📊 NHẬN ĐƯỢC KẾT QUẢ VÁN MỚI:', data);
    
    // Tự động reload lịch sử nếu modal đang mở
    const historyModal = document.getElementById('historyModal');
    if (historyModal && historyModal.style.display === 'flex' && currentUser) {
        console.log('📜 Modal lịch sử đang mở - cập nhật ngay');
        setTimeout(() => {
            authFetch(`/api/bets/${currentUser.id}`)
                .then(res => res.json())
                .then(histData => {
                    if (histData.success) {
                        const container = document.getElementById('playerHistory');
                        if (container) {
                            console.log('✅ Đã reload lịch sử thành công:', histData.bets.length, 'cược');
                            const completedBets = histData.bets.filter(bet => bet.result && bet.status !== 'cancelled');
                            // Re-render lịch sử mới
                            showHistory();
                        }
                    }
                })
                .catch(err => console.error('❌ Lỗi reload lịch sử:', err));
        }, 1500); // Chờ 1.5 giây cho server lưu dữ liệu
    } else {
        console.log('📜 Modal lịch sử đang đóng - dữ liệu sẽ được cập nhật khi mở');
    }
    
    const lastResultDiv = document.getElementById('lastResult');
    const resultTextSpan = document.getElementById('resultText');
    
    let resultText = '';
    if (data.number) {
        resultText = `Số ${data.number} - ${data.result}`;
        if (data.parity) {
            resultText += ` - ${data.parity}`;
        }
    } else {
        resultText = data.result;
    }
    
    updateRoadmap(data.roadmapHistory);
    
    // Hiển thị 3 mặt xí ngầu kết quả
    updateDiceResultDisplay(data.dice1, data.dice2, data.dice3);
    
    // Hiển thị Bảo Indicator nếu có Bảo Xĩu hoặc Bảo Tài
    if (data.hasBao) {
        showBaoIndicator(data.dice1, data.isBaoXiu, data.isBaoTai);
    }
    
    // Hiệu ứng chớp chớp cho các phím kết quả
    highlightResultButtons(data);
    
    const myBets = data.bets.filter(bet => bet.userId === currentUser.id);
    
    if (myBets.length > 0) {
        let totalBetAmount = 0;
        let totalReceived = 0;
        let detailsText = '';
        
        // Bảng tỷ lệ cho đặt số cụ thể
        const numberOdds = {
            4: 30, 5: 18, 6: 14, 7: 12, 8: 8, 9: 6, 10: 6,
            11: 6, 12: 6, 13: 8, 14: 12, 15: 14, 16: 18, 17: 30
        };
        
        let totalRefundAmount = 0;
        let hasRefund = false;
        let refundBetType = '';
        
        myBets.forEach(bet => {
            totalBetAmount += bet.amount;
            
            if (bet.isRefund) {
                // Trường hợp Bảo: được hoàn tiền
                hasRefund = true;
                totalRefundAmount += bet.amount;
                refundBetType = bet.type;
                totalReceived += bet.amount;
                // Ghi rõ loại Bảo khi hoàn tiền
                const baoTypeText = data.isBaoXiu ? 'BẢO XỈU' : (data.isBaoTai ? 'BẢO TÀI' : 'BẢO');
                detailsText += `${bet.type}: HOÀN TIỀN (${baoTypeText}) | `;
            } else if (bet.won) {
                let receivedAmount;
                if (bet.type.startsWith('triple')) {
                    // Cược bảo 3 mặt giống nhau: Tổng nhận = tiền cược × 150 × 0.97
                    receivedAmount = Math.floor(bet.amount * 150 * 0.97);
                    const tripleNum = bet.type.replace('triple', '');
                    const betTypeName = `🎰 Bảo ${tripleNum}${tripleNum}${tripleNum}`;
                    detailsText += `${betTypeName}: +${(receivedAmount - bet.amount).toLocaleString()} | `;
                } else if (bet.type.startsWith('dice')) {
                    // Cược mặt xúc xắc: Tiền thắng = tiền cược × số mặt × 0.97
                    // Tổng nhận = tiền gốc + tiền thắng
                    const diceMultiplier = bet.diceMultiplier || 1;
                    const winAmount = Math.floor(bet.amount * diceMultiplier * 0.97);
                    receivedAmount = bet.amount + winAmount;
                    
                    // Hiển thị tên mặt xí ngầu đẹp hơn
                    const diceNum = bet.type.replace('dice', '');
                    const betTypeName = `🎲${diceNum} (x${diceMultiplier})`;
                    detailsText += `${betTypeName}: +${(receivedAmount - bet.amount).toLocaleString()} | `;
                } else if (!isNaN(bet.type)) {
                    // Đặt số cụ thể: Tiền thắng = Vốn × Tỷ lệ × 0.97
                    //                Tổng nhận = Tiền thắng + Vốn
                    const betNumber = parseInt(bet.type);
                    const multiplier = numberOdds[betNumber] || 1;
                    const winAmount = Math.floor(bet.amount * multiplier * 0.97);
                    receivedAmount = bet.amount + winAmount;
                    detailsText += `${bet.type}: +${winAmount.toLocaleString()} | `;
                } else {
                    // Đặt Tài/Xỉu/Chẵn/Lẻ: nhận = vốn + lời (0.97)
                    receivedAmount = bet.amount + Math.floor(bet.amount * 0.97);
                    detailsText += `${bet.type}: +${(receivedAmount - bet.amount).toLocaleString()} | `;
                }
                totalReceived += receivedAmount;
            } else {
                // Hiển thị tên mặt xí ngầu đẹp hơn khi thua
                let betTypeName = bet.type;
                if (bet.type.startsWith('triple')) {
                    const tripleNum = bet.type.replace('triple', '');
                    betTypeName = `🎰 Bảo ${tripleNum}${tripleNum}${tripleNum}`;
                } else if (bet.type.startsWith('dice')) {
                    const diceNum = bet.type.replace('dice', '');
                    betTypeName = `🎲${diceNum}`;
                }
                
                // Nếu là trường hợp Bảo, ghi rõ loại Bảo khi thua
                if (data.hasBao && (bet.type === 'Tài' || bet.type === 'Xỉu')) {
                    const baoTypeText = data.isBaoXiu ? 'BẢO XỈU' : 'BẢO TÀI';
                    detailsText += `${betTypeName} (${baoTypeText}): -${bet.amount.toLocaleString()} | `;
                } else {
                    detailsText += `${betTypeName}: -${bet.amount.toLocaleString()} | `;
                }
            }
        });
        
        const netResult = totalReceived - totalBetAmount;
        
        if (hasRefund && netResult === 0) {
            // Trường hợp chỉ có hoàn tiền (không thắng, không thua)
            const baoTypeText = data.isBaoXiu ? 'BẢO XỈU' : (data.isBaoTai ? 'BẢO TÀI' : 'BẢO');
            showRefundEffect(totalRefundAmount, baoTypeText);
            resultTextSpan.style.color = '#4ecdc4';
            resultTextSpan.textContent = `💰 ${resultText} | ${baoTypeText} - HOÀN TIỀN: ${totalRefundAmount.toLocaleString()}đ`;
            playSound('click');
        } else if (hasRefund && netResult !== 0) {
            // Trường hợp có cả hoàn tiền và thắng/thua (đặt nhiều cửa)
            const baoTypeText = data.isBaoXiu ? 'BẢO XỈU' : (data.isBaoTai ? 'BẢO TÀI' : 'BẢO');
            if (netResult > 0) {
                showWinEffect(resultText, netResult);
                resultTextSpan.style.color = '#4ade80';
                resultTextSpan.textContent = `🎉 ${resultText} | ${baoTypeText} - Hoàn: ${totalRefundAmount.toLocaleString()}đ | Tổng: +${netResult.toLocaleString()}đ`;
                playSound('win');
            } else {
                showLoseEffect(resultText, Math.abs(netResult));
                resultTextSpan.style.color = '#f87171';
                resultTextSpan.textContent = `💪 ${resultText} | ${baoTypeText} - Hoàn: ${totalRefundAmount.toLocaleString()}đ | Tổng: ${netResult.toLocaleString()}đ`;
                playSound('lose');
            }
        } else if (netResult > 0) {
            showWinEffect(resultText, netResult);
            resultTextSpan.style.color = '#4ade80';
            resultTextSpan.textContent = `🎉 ${resultText} | Tổng: +${netResult.toLocaleString()}đ`;
            playSound('win');
        } else if (netResult < 0) {
            showLoseEffect(resultText, Math.abs(netResult));
            resultTextSpan.style.color = '#f87171';
            resultTextSpan.textContent = `💪 ${resultText} | Tổng: ${netResult.toLocaleString()}đ`;
            playSound('lose');
        } else {
            resultTextSpan.style.color = '#ffd700';
            resultTextSpan.textContent = `⚖️ ${resultText} | Tổng: HÒA (0đ)`;
        }
        
        if (myBets.length > 0) {
            setTimeout(() => {
                showResultDetails(resultText, detailsText.slice(0, -3), netResult, data.dice1, data.dice2, data.dice3, totalBetAmount);
            }, 1500);
        }
    } else {
        // Hiển thị kết quả ngay cả khi người chơi không đặt cược
        resultTextSpan.style.color = '#ffd700';
        resultTextSpan.textContent = `🎲 ${resultText}`;
    }
    
    // ====== XÓA SỐ TIỀN CƯỢC SAU KHI TÍNH TIỀN XONG ======
    currentBets = {};
    updateBetDisplay();
    
    isLocked = false;
    
    if (lockTimer) {
        clearInterval(lockTimer);
        lockTimer = null;
    }
    
    if (autoLockTimer) {
        clearTimeout(autoLockTimer);
        autoLockTimer = null;
    }
    
    if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
    }
    
    if (autoUnlockAfterResultTimer) {
        clearTimeout(autoUnlockAfterResultTimer);
        autoUnlockAfterResultTimer = null;
    }
    
    const cancelBtn = document.querySelector('.cancel-action-btn');
    if (cancelBtn) {
        cancelBtn.disabled = false;
        cancelBtn.style.opacity = '1';
        cancelBtn.style.cursor = 'pointer';
        cancelBtn.textContent = 'HỦY CƯỢC';
    }
    
    selectedBetType = null;
    
    // ====== COORDINATOR: Khóa ngay sau khi công bố ======
    lockBettingUI('RESULT');
    
    // ====== COORDINATOR: Tính toán thời điểm mở khóa ======
    const now = Date.now();
    const resultTime = now;
    const standardUnlockDelay = 18000; // 18 giây
    
    let unlockDelay = standardUnlockDelay;
    
    if (expectedCloseAtTimestamp) {
        const timeUntilClose = expectedCloseAtTimestamp - now;
        const timeUntilPreClose = timeUntilClose - 1000; // Trước 1 giây
        
        // Unlock delay = min(18s, thời gian đến pre-close)
        unlockDelay = Math.min(standardUnlockDelay, Math.max(0, timeUntilPreClose));
        
        console.log(`📊 [RESULT] Thời gian đến ngưng cửa: ${(timeUntilClose / 1000).toFixed(1)}s`);
        console.log(`📊 [RESULT] Unlock delay: ${(unlockDelay / 1000).toFixed(1)}s`);
        
        // Schedule pre-close lock ngay
        schedulePreCloseLock();
    } else {
        console.log('⚠️ [RESULT] Không có expectedCloseAtTimestamp, dùng 18s mặc định');
    }
    
    // Schedule auto unlock
    if (unlockDelay > 0) {
        console.log(`⏰ [RESULT] Schedule mở khóa sau ${(unlockDelay / 1000).toFixed(1)}s`);
        autoUnlockAfterResultTimer = setTimeout(() => {
            unlockBettingUI('AUTO-UNLOCK');
            // Reschedule pre-close lock để chắc chắn
            schedulePreCloseLock();
        }, unlockDelay);
    } else {
        console.log('⚠️ [RESULT] Unlock delay <= 0, giữ khóa đến khi server gửi event');
    }
    
    authFetch(`/api/user/${currentUser.id}`)
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                updateBalance(data.user.balance);
            }
        });
});

function highlightResultButtons(data) {
    // HIỆU ỨNG CHO XÚC XẮC 1-6 - GIỮ LẠI HIỆU ỨNG VÀNG
    const winningDiceButtons = [];
    if (data.dice1 !== null && data.dice1 !== undefined) {
        const dice1Elements = document.querySelectorAll(`.dice-icon-btn.dice-${data.dice1}`);
        winningDiceButtons.push(...dice1Elements);
    }
    if (data.dice2 !== null && data.dice2 !== undefined) {
        const dice2Elements = document.querySelectorAll(`.dice-icon-btn.dice-${data.dice2}`);
        winningDiceButtons.push(...dice2Elements);
    }
    if (data.dice3 !== null && data.dice3 !== undefined) {
        const dice3Elements = document.querySelectorAll(`.dice-icon-btn.dice-${data.dice3}`);
        winningDiceButtons.push(...dice3Elements);
    }
    
    // Thêm class chớp vàng cho các mặt xúc xắc thắng
    winningDiceButtons.forEach(btn => {
        btn.classList.add('winning-dice');
    });
    
    // HIỆU ỨNG CHỚ NHÁY CHO TÀI/XỈU
    const totalNumber = data.number;
    if (totalNumber >= 3 && totalNumber <= 10) {
        // Xỉu: 3-10
        const xiuBox = document.querySelector('.xiu-box');
        if (xiuBox) {
            xiuBox.classList.add('result-winning');
        }
    } else if (totalNumber >= 11 && totalNumber <= 18) {
        // Tài: 11-18
        const taiBox = document.querySelector('.tai-box');
        if (taiBox) {
            taiBox.classList.add('result-winning');
        }
    }
    
    // HIỆU ỨNG CHỚ NHÁY CHO CHẴN/LẺ
    if (data.parity) {
        if (data.parity === 'Chẵn') {
            const chanBox = document.querySelector('.chan-box-fixed');
            if (chanBox) {
                chanBox.classList.add('result-winning');
            }
        } else if (data.parity === 'Lẻ') {
            const leBox = document.querySelector('.le-box-fixed');
            if (leBox) {
                leBox.classList.add('result-winning');
            }
        }
    }
    
    // HIỆU ỨNG PHÓNG TO 5 LẦN CHO NÚT SỐ (4-17) - GIỮ 1 GIÂY
    if (totalNumber >= 4 && totalNumber <= 17) {
        const numberBoxes = document.querySelectorAll('.num-box');
        numberBoxes.forEach(box => {
            const boxText = box.querySelector('p');
            if (boxText && parseInt(boxText.textContent) === totalNumber) {
                box.classList.add('number-winning');
            }
        });
    }
    
    // Sau 1.2 giây thì tắt hiệu ứng phóng to 5x cho nút số
    setTimeout(() => {
        document.querySelectorAll('.num-box').forEach(box => {
            box.classList.remove('number-winning');
        });
    }, 1200);
    
    // Sau 3 giây thì ngừng hiệu ứng chớp nháy cho các nút khác
    setTimeout(() => {
        winningDiceButtons.forEach(btn => {
            btn.classList.remove('winning-dice');
        });
        
        document.querySelectorAll('.xiu-box, .tai-box, .chan-box-fixed, .le-box-fixed').forEach(box => {
            box.classList.remove('result-winning');
        });
    }, 3000);
}

function createDiceDots(diceValue) {
    const dots = [];
    for (let i = 0; i < diceValue; i++) {
        dots.push('<span class="dot"></span>');
    }
    return dots.join('');
}

function showBaoIndicator(diceValue, isBaoXiu, isBaoTai) {
    const baoIndicator = document.getElementById('baoIndicator');
    const baoText = document.getElementById('baoText');
    const baoDice1 = document.getElementById('baoDice1');
    const baoDice2 = document.getElementById('baoDice2');
    const baoDice3 = document.getElementById('baoDice3');
    
    if (!baoIndicator || !baoText || !baoDice1 || !baoDice2 || !baoDice3) {
        return;
    }
    
    const dots = createDiceDots(diceValue);
    baoDice1.className = `bao-dice dice-${diceValue}`;
    baoDice2.className = `bao-dice dice-${diceValue}`;
    baoDice3.className = `bao-dice dice-${diceValue}`;
    baoDice1.innerHTML = dots;
    baoDice2.innerHTML = dots;
    baoDice3.innerHTML = dots;
    
    if (isBaoXiu) {
        baoText.textContent = 'BẢO XĨU';
        baoText.style.color = '#4ecdc4';
    } else if (isBaoTai) {
        baoText.textContent = 'BẢO TÀI';
        baoText.style.color = '#ff6b6b';
    }
    
    baoIndicator.style.display = 'flex';
    
    setTimeout(() => {
        baoIndicator.style.display = 'none';
    }, 4000);
}

function showWinEffect(result, amount) {
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        bottom: 60px;
        left: 50%;
        transform: translateX(-50%);
        background: linear-gradient(135deg, #FFD700 0%, #FFA500 100%);
        color: #000;
        padding: 10px 20px;
        border-radius: 8px;
        font-size: 14px;
        font-weight: bold;
        z-index: 9999;
        box-shadow: 0 4px 15px rgba(255, 215, 0, 0.5);
        text-align: center;
        animation: slideUpFade 0.3s ease-out;
        min-width: 200px;
    `;
    
    notification.innerHTML = `
        🎉 Thắng: <span style="font-size: 16px;">+${amount.toLocaleString()}</span> VNĐ
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'fadeOut 0.3s ease-out';
        setTimeout(() => {
            notification.remove();
        }, 300);
    }, 1500);
}

function showLoseEffect(result, amount) {
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        bottom: 60px;
        left: 50%;
        transform: translateX(-50%);
        background: linear-gradient(135deg, #FFD700 0%, #FFA500 100%);
        color: #000;
        padding: 10px 20px;
        border-radius: 8px;
        font-size: 14px;
        font-weight: bold;
        z-index: 9999;
        box-shadow: 0 4px 15px rgba(255, 215, 0, 0.5);
        text-align: center;
        animation: slideUpFade 0.3s ease-out;
        min-width: 200px;
    `;
    
    notification.innerHTML = `
        💪 Thua: <span style="font-size: 16px;">-${amount.toLocaleString()}</span> VNĐ
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'fadeOut 0.3s ease-out';
        setTimeout(() => {
            notification.remove();
        }, 300);
    }, 1500);
}

function showRefundEffect(refundAmount, baoType) {
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        bottom: 60px;
        left: 50%;
        transform: translateX(-50%);
        background: linear-gradient(135deg, #4ecdc4 0%, #44a5a0 100%);
        color: #fff;
        padding: 10px 20px;
        border-radius: 8px;
        font-size: 14px;
        font-weight: bold;
        z-index: 9999;
        box-shadow: 0 4px 15px rgba(78, 205, 196, 0.5);
        text-align: center;
        animation: slideUpFade 0.3s ease-out;
        min-width: 200px;
    `;
    
    notification.innerHTML = `
        💰 ${baoType} - HOÀN TIỀN: <span style="font-size: 16px;">${refundAmount.toLocaleString()}</span> VNĐ
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'fadeOut 0.3s ease-out';
        setTimeout(() => {
            notification.remove();
        }, 300);
    }, 2000);
}

function showAutoNotification(message) {
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: rgba(0, 0, 0, 0.95);
        color: #fff;
        padding: 30px 40px;
        border-radius: 15px;
        z-index: 10000;
        font-size: 18px;
        text-align: center;
        white-space: pre-line;
        border: 2px solid #ffd700;
        box-shadow: 0 0 30px rgba(255, 215, 0, 0.5);
        animation: fadeIn 0.3s;
        max-width: 90%;
        line-height: 1.6;
    `;
    
    notification.textContent = message;
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'fadeOut 0.3s';
        setTimeout(() => {
            notification.remove();
        }, 300);
    }, 2000);
}

function showResultDetails(resultText, detailsText, netResult, dice1, dice2, dice3, totalBetAmount) {
    const detailPanel = document.createElement('div');
    detailPanel.style.cssText = `
        position: fixed;
        bottom: 50px;
        left: 50%;
        transform: translateX(-50%);
        background: linear-gradient(135deg, #2d3436, #000000);
        color: #fff;
        padding: 15px 25px;
        border-radius: 12px;
        font-size: 14px;
        font-weight: bold;
        z-index: 10000;
        box-shadow: 0 8px 30px rgba(0, 0, 0, 0.8);
        animation: slideUpAndFade 3s forwards;
        text-align: left;
        max-width: 90%;
        border: 2px solid #ffd700;
    `;
    
    const totalColor = netResult >= 0 ? '#4ade80' : '#f87171';
    const totalSign = netResult >= 0 ? '+' : '';
    
    // Tạo HTML cho 3 viên xí ngầu
    const diceHTML = (dice1 && dice2 && dice3) ? `
        <div style="display: flex; gap: 5px; justify-content: center; margin-bottom: 8px;">
            ${createDiceHTMLTiny(dice1)}
            ${createDiceHTMLTiny(dice2)}
            ${createDiceHTMLTiny(dice3)}
        </div>
    ` : '';
    
    detailPanel.innerHTML = `
        <div style="text-align: center;">
            <div style="font-size: 16px; color: #ffd700; margin-bottom: 8px;">📊 Thống kê cược:</div>
            ${diceHTML}
            <div style="margin-bottom: 8px; line-height: 1.6; font-size: 13px;">
                ${detailsText.split('|').map(line => {
                    const trimmed = line.trim();
                    if (!trimmed) return '';
                    
                    // Xác định màu sắc dựa trên nội dung
                    let color = '#fff';
                    if (trimmed.includes('HOÀN TIỀN')) {
                        color = '#4ecdc4'; // Cyan cho hoàn tiền
                    } else if (trimmed.includes('+')) {
                        color = '#4ade80'; // Xanh lá cho thắng
                    } else if (trimmed.includes('-')) {
                        color = '#f87171'; // Đỏ cho thua
                    }
                    
                    return `<div style="color: ${color};">• ${trimmed}</div>`;
                }).join('')}
            </div>
            <div style="border-top: 2px solid #ffd700; padding-top: 8px; margin-top: 8px;">
                <span style="color: #ffd700;">Tổng cược: ${totalBetAmount.toLocaleString()} VNĐ</span><br>
                <span style="font-size: 16px; color: ${totalColor}; font-weight: bold;">
                    ${totalSign}${netResult.toLocaleString()} VNĐ
                </span>
            </div>
        </div>
    `;
    
    document.body.appendChild(detailPanel);
    
    setTimeout(() => {
        detailPanel.remove();
    }, 3000);
}

function createDiceHTMLTiny(number) {
    const dotPositions = {
        1: ['center'],
        2: ['top-left', 'bottom-right'],
        3: ['top-left', 'center', 'bottom-right'],
        4: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
        5: ['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'],
        6: ['top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right']
    };
    
    const positions = dotPositions[number] || [];
    const dotColor = (number === 1 || number === 4) ? '#dc2626' : '#000';
    
    return `
        <div style="
            width: 22px;
            height: 22px;
            background: linear-gradient(145deg, #b0e0e6, #87ceeb);
            border: 1.5px solid #000;
            border-radius: 4px;
            box-shadow: 
                0 2px 0 #000,
                0 2px 5px rgba(0,0,0,0.4),
                inset 0 1px 2px rgba(255,255,255,0.5);
            display: grid;
            grid-template: repeat(3, 1fr) / repeat(3, 1fr);
            padding: 2px;
            gap: 1px;
            display: inline-grid;
        ">
            ${positions.map(pos => {
                let gridArea = '';
                if (pos === 'top-left') gridArea = '1 / 1';
                else if (pos === 'top-right') gridArea = '1 / 3';
                else if (pos === 'center') gridArea = '2 / 2';
                else if (pos === 'middle-left') gridArea = '2 / 1';
                else if (pos === 'middle-right') gridArea = '2 / 3';
                else if (pos === 'bottom-left') gridArea = '3 / 1';
                else if (pos === 'bottom-right') gridArea = '3 / 3';
                
                return `<div style="
                    grid-area: ${gridArea};
                    width: 4px;
                    height: 4px;
                    background: ${dotColor};
                    border-radius: 50%;
                    margin: auto;
                "></div>`;
            }).join('')}
        </div>
    `;
}

function createDiceHTMLSmall(number) {
    const dotPositions = {
        1: ['center'],
        2: ['top-left', 'bottom-right'],
        3: ['top-left', 'center', 'bottom-right'],
        4: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
        5: ['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'],
        6: ['top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right']
    };
    
    const positions = dotPositions[number] || [];
    const dotColor = (number === 1 || number === 4) ? '#dc2626' : '#000';
    
    return `
        <div style="
            width: 35px;
            height: 35px;
            background: linear-gradient(145deg, #b0e0e6, #87ceeb);
            border: 2px solid #000;
            border-radius: 6px;
            box-shadow: 
                0 3px 0 #000,
                0 4px 8px rgba(0,0,0,0.5),
                inset 0 1px 3px rgba(255,255,255,0.5),
                inset 0 -1px 3px rgba(0,0,0,0.2);
            display: grid;
            grid-template: repeat(3, 1fr) / repeat(3, 1fr);
            padding: 4px;
            gap: 2px;
            transform: translateY(-1px);
        ">
            ${positions.map(pos => {
                let gridArea = '';
                if (pos === 'top-left') gridArea = '1 / 1';
                else if (pos === 'top-right') gridArea = '1 / 3';
                else if (pos === 'center') gridArea = '2 / 2';
                else if (pos === 'middle-left') gridArea = '2 / 1';
                else if (pos === 'middle-right') gridArea = '2 / 3';
                else if (pos === 'bottom-left') gridArea = '3 / 1';
                else if (pos === 'bottom-right') gridArea = '3 / 3';
                
                return `<div style="
                    grid-area: ${gridArea};
                    width: 6px;
                    height: 6px;
                    background: ${dotColor};
                    border-radius: 50%;
                    margin: auto;
                    box-shadow: 0 1px 2px rgba(0,0,0,0.3);
                "></div>`;
            }).join('')}
        </div>
    `;
}

function createDiceHTML(number) {
    const dotPositions = {
        1: ['center'],
        2: ['top-left', 'bottom-right'],
        3: ['top-left', 'center', 'bottom-right'],
        4: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
        5: ['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'],
        6: ['top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right']
    };
    
    const positions = dotPositions[number] || [];
    const dotColor = (number === 1 || number === 4) ? '#dc2626' : '#000';
    
    return `
        <div style="
            width: 60px;
            height: 60px;
            background: linear-gradient(145deg, #b0e0e6, #87ceeb);
            border: 2px solid #000;
            border-radius: 10px;
            box-shadow: 
                0 6px 0 #000,
                0 8px 15px rgba(0,0,0,0.5),
                inset 0 2px 5px rgba(255,255,255,0.5),
                inset 0 -2px 5px rgba(0,0,0,0.2);
            display: grid;
            grid-template: repeat(3, 1fr) / repeat(3, 1fr);
            padding: 8px;
            gap: 4px;
            transform: translateY(-2px);
        ">
            ${positions.map(pos => {
                let gridArea = '';
                if (pos === 'top-left') gridArea = '1 / 1';
                else if (pos === 'top-right') gridArea = '1 / 3';
                else if (pos === 'center') gridArea = '2 / 2';
                else if (pos === 'middle-left') gridArea = '2 / 1';
                else if (pos === 'middle-right') gridArea = '2 / 3';
                else if (pos === 'bottom-left') gridArea = '3 / 1';
                else if (pos === 'bottom-right') gridArea = '3 / 3';
                
                return `<div style="
                    grid-area: ${gridArea};
                    width: 10px;
                    height: 10px;
                    background: ${dotColor};
                    border-radius: 50%;
                    margin: auto;
                    box-shadow: 0 2px 3px rgba(0,0,0,0.3);
                "></div>`;
            }).join('')}
        </div>
    `;
}

const style = document.createElement('style');
style.textContent = `
    @keyframes slideUp {
        from { bottom: -50%; }
        to { bottom: 0; }
    }
    @keyframes slideDown {
        from { bottom: 0; }
        to { bottom: -50%; }
    }
`;
document.head.appendChild(style);

socket.on('betApproved', (bet) => {
    if (bet.userId === currentUser.id) {
        playSound('click');
    }
});

socket.on('betCancelled', (bet) => {
    if (bet.userId === currentUser.id) {
        if (currentBets[bet.type]) {
            currentBets[bet.type] -= bet.amount;
            if (currentBets[bet.type] <= 0) {
                delete currentBets[bet.type];
            }
            updateBetDisplay();
        }
    }
});

let roadmapHistory = [];

function loadRoadmapHistory() {
    authFetch('/api/roadmap-history')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                roadmapHistory = data.roadmapHistory || [];
                renderRoadmap();
            }
        })
        .catch(err => {
            console.error('Error loading roadmap history:', err);
        });
}

function updateRoadmap(newRoadmapHistory) {
    if (newRoadmapHistory) {
        roadmapHistory = newRoadmapHistory;
        renderRoadmap();
    }
}

function renderRoadmap() {
    const grid = document.getElementById('roadmapGrid');
    if (!grid) return;
    
    grid.innerHTML = '';
    
    const MAX_ROWS = 6;
    const columns = [];
    let currentColumn = [];
    let lastType = null;
    
    roadmapHistory.forEach((item, index) => {
        const currentType = item.className;
        
        if (lastType === null) {
            currentColumn.push(item);
            lastType = currentType;
        }
        else if (currentType === lastType) {
            if (currentColumn.length < MAX_ROWS) {
                currentColumn.push(item);
            } else {
                columns.push([...currentColumn]);
                currentColumn = [item];
            }
        }
        else {
            columns.push([...currentColumn]);
            currentColumn = [item];
            lastType = currentType;
        }
    });
    
    if (currentColumn.length > 0) {
        columns.push(currentColumn);
    }
    
    const totalColumns = columns.length;
    grid.style.gridTemplateColumns = `repeat(${totalColumns}, 20px)`;
    grid.style.gridTemplateRows = `repeat(${MAX_ROWS}, 20px)`;
    
    for (let col = 0; col < totalColumns; col++) {
        const columnData = columns[col];
        
        for (let row = 0; row < MAX_ROWS; row++) {
            const cell = document.createElement('div');
            cell.className = 'roadmap-cell';
            
            if (row < columnData.length) {
                const item = columnData[row];
                cell.classList.add(item.className);
                cell.textContent = item.type;
            } else {
                cell.classList.add('empty');
            }
            
            cell.style.gridColumn = col + 1;
            cell.style.gridRow = row + 1;
            
            grid.appendChild(cell);
        }
    }
    
    setTimeout(() => {
        grid.scrollLeft = grid.scrollWidth - grid.clientWidth;
    }, 100);
    
    renderHistoryMini();
}

function renderHistoryMini() {
    const historyBox = document.getElementById('historyBoxMini');
    if (!historyBox) return;
    
    historyBox.innerHTML = '';
    
    const last15 = roadmapHistory.slice(-15);
    
    last15.forEach(item => {
        const resultDiv = document.createElement('div');
        resultDiv.className = `result-mini ${item.className}`;
        resultDiv.textContent = item.type;
        historyBox.appendChild(resultDiv);
    });
    
    updateHistorySidebar();
}

function updateHistorySidebar() {
    const sidebar = document.getElementById('diceHistorySidebar');
    if (!sidebar) return;
    
    sidebar.innerHTML = '';
    
    const resultsWithDice = roadmapHistory.filter(item => 
        item.dice1 && item.dice2 && item.dice3
    );
    
    resultsWithDice.forEach(result => {
        [result.dice1, result.dice2, result.dice3].forEach(diceValue => {
            const diceCell = document.createElement('div');
            diceCell.className = `dice-history-cell dice-${diceValue}`;
            
            for (let i = 0; i < diceValue; i++) {
                const dot = document.createElement('span');
                dot.className = 'dot-mini';
                diceCell.appendChild(dot);
            }
            
            sidebar.appendChild(diceCell);
        });
    });
}

function updateDiceResultDisplay(dice1, dice2, dice3) {
    const diceResultDisplay = document.getElementById('diceResultDisplay');
    
    if (dice1 === null || dice1 === undefined || 
        dice2 === null || dice2 === undefined || 
        dice3 === null || dice3 === undefined) {
        diceResultDisplay.style.display = 'none';
        return;
    }
    
    const createDiceFace = (value) => {
        const dots = [];
        for (let i = 0; i < value; i++) {
            dots.push('<span class="dot-white"></span>');
        }
        return `<div class="dice-result-item face-${value}">${dots.join('')}</div>`;
    };
    
    diceResultDisplay.innerHTML = createDiceFace(dice1) + createDiceFace(dice2) + createDiceFace(dice3);
    diceResultDisplay.style.display = 'flex';
    
    diceResultDisplay.classList.remove('animate-pulse');
    void diceResultDisplay.offsetWidth;
    diceResultDisplay.classList.add('animate-pulse');
    
    setTimeout(() => {
        diceResultDisplay.classList.remove('animate-pulse');
    }, 1500);
}

function lockBettingButtons() {
    console.log('🔒 [AUTO-LOCK] Tự động khóa nút trước 5 giây để tránh spam');
    
    const allBetCells = document.querySelectorAll('.bet-cell, .num-cell, .dice-cell, .num-box, .tai-box, .xiu-box, .chan-box-fixed, .le-box-fixed, .dice-icon-btn, .dice-triple-box');
    const allChips = document.querySelectorAll('.chip');
    const actionButtons = document.querySelectorAll('.bet-action-btn, .cancel-action-btn');
    
    allBetCells.forEach(cell => {
        cell.classList.remove('betting-active');
        cell.classList.add('betting-disabled');
        cell.style.pointerEvents = 'none';
    });
    
    allChips.forEach(chip => {
        chip.classList.remove('betting-active');
        chip.classList.add('betting-disabled');
        chip.style.pointerEvents = 'none';
    });
    
    actionButtons.forEach(btn => {
        btn.classList.remove('betting-active');
        btn.classList.add('betting-disabled');
        btn.style.pointerEvents = 'none';
        if (btn.tagName === 'BUTTON') {
            btn.disabled = true;
        }
    });
    
    isBettingAllowed = false;
    
    showAutoNotification('⏰ Sắp đóng cửa - Đã khóa đặt cược!');
}

function scheduleAutoLockBeforeClose() {
    if (preCloseLockTimer) {
        clearTimeout(preCloseLockTimer);
        preCloseLockTimer = null;
    }
    
    if (!expectedCloseAtTimestamp) {
        console.log('⚠️ [AUTO-LOCK] Không có expectedCloseAtTimestamp - bỏ qua auto-lock');
        return;
    }
    
    const now = Date.now();
    const timeUntilClose = expectedCloseAtTimestamp - now;
    const preCloseDelay = Math.max(0, timeUntilClose - 5000); // Khóa trước 5 giây
    
    console.log(`📅 [AUTO-LOCK] Expected close at: ${new Date(expectedCloseAtTimestamp).toISOString()}`);
    console.log(`📅 [AUTO-LOCK] Thời gian còn lại đến đóng cửa: ${(timeUntilClose / 1000).toFixed(1)}s`);
    console.log(`📅 [AUTO-LOCK] Sẽ khóa sau: ${(preCloseDelay / 1000).toFixed(1)}s`);
    
    if (preCloseDelay > 0 && preCloseDelay < 3600000) { // Giới hạn tối đa 1 giờ để tránh lỗi
        preCloseLockTimer = setTimeout(() => {
            lockBettingButtons();
        }, preCloseDelay);
        
        console.log(`✅ [AUTO-LOCK] Đã schedule auto-lock trước 5s so với thời gian đóng cửa`);
    } else if (preCloseDelay <= 0) {
        console.log('⚠️ [AUTO-LOCK] Thời gian đóng cửa đã qua hoặc quá gần (<5s), khóa ngay lập tức');
        lockBettingButtons();
    } else {
        console.log('⚠️ [AUTO-LOCK] Thời gian delay không hợp lệ (>1h), bỏ qua');
    }
}

function checkBettingStatus() {
    authFetch('/api/betting-status')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                console.log('📊 Current betting status:', data.isBettingOpen ? 'OPEN' : 'CLOSED');
                isBettingAllowed = data.isBettingOpen;
                
                const allBetCells = document.querySelectorAll('.bet-cell, .num-cell, .dice-cell, .num-box, .tai-box, .xiu-box, .chan-box-fixed, .le-box-fixed, .dice-icon-btn, .dice-triple-box');
                const allChips = document.querySelectorAll('.chip');
                const actionButtons = document.querySelectorAll('.bet-action-btn, .cancel-action-btn');
                const bettingStatus = document.getElementById('bettingStatus');
                
                if (data.isBettingOpen) {
                    console.log('🔓 Khởi tạo: Các nút ĐƯỢC MỞ KHÓA - Cho phép đặt cược');
                    allBetCells.forEach(cell => {
                        cell.classList.add('betting-active');
                        cell.classList.remove('betting-disabled');
                        cell.style.pointerEvents = 'auto';
                    });
                    
                    allChips.forEach(chip => {
                        chip.classList.add('betting-active');
                        chip.classList.remove('betting-disabled');
                        chip.style.pointerEvents = 'auto';
                    });
                    
                    actionButtons.forEach(btn => {
                        btn.classList.add('betting-active');
                        btn.classList.remove('betting-disabled');
                        btn.style.pointerEvents = 'auto';
                        if (btn.tagName === 'BUTTON') {
                            btn.disabled = false;
                        }
                    });
                    
                    if (bettingStatus) {
                        bettingStatus.textContent = 'N';
                        bettingStatus.style.color = '#4CAF50';
                    }
                    showWalletButtonTemporarily();
                } else {
                    console.log('🔒 Khởi tạo: Các nút BỊ KHÓA - Chặn đặt cược');
                    allBetCells.forEach(cell => {
                        cell.classList.remove('betting-active');
                        cell.classList.add('betting-disabled');
                        cell.style.pointerEvents = 'none';
                    });
                    
                    allChips.forEach(chip => {
                        chip.classList.remove('betting-active');
                        chip.classList.add('betting-disabled');
                        chip.style.pointerEvents = 'none';
                    });
                    
                    actionButtons.forEach(btn => {
                        btn.classList.remove('betting-active');
                        btn.classList.add('betting-disabled');
                        btn.style.pointerEvents = 'none';
                        if (btn.tagName === 'BUTTON') {
                            btn.disabled = true;
                        }
                    });
                    
                    if (bettingStatus) {
                        bettingStatus.textContent = 'X';
                        bettingStatus.style.color = '#FF4444';
                    }
                    showWalletButtonTemporarily();
                }
            }
        })
        .catch(err => {
            console.error('❌ Error checking betting status:', err);
        });
}

// Thêm vòng tròn đen cho tất cả chip
function initChipSelectionRings() {
    const allChips = document.querySelectorAll('.chip');
    allChips.forEach(chip => {
        // Kiểm tra xem đã có vòng tròn chưa
        if (!chip.querySelector('.chip-selection-ring')) {
            const ring = document.createElement('div');
            ring.className = 'chip-selection-ring';
            chip.appendChild(ring);
        }
    });
}

function initGame() {
    updateBalance(currentUser.balance);
    
    socket.emit('userOnline', {
        userId: currentUser.id,
        username: currentUser.username,
        role: currentUser.role,
        sessionId: sessionId
    });
    
    loadRoadmapHistory();
    checkBettingStatus();
    initMediaFeatures();
    initChipSelectionRings(); // Thêm vòng tròn cho tất cả chip
    
    const firstChip = document.getElementById('replaceableChip1');
    if (firstChip) {
        firstChip.classList.add('chip-selected');
        const chipAmount = parseInt(firstChip.getAttribute('data-amount')) || 10000;
        selectedChipAmount = chipAmount;
        console.log('✅ Auto-selected first chip:', chipAmount);
    }
    
    if (!userInteracted) {
        initAudioContext();
        userInteracted = true;
        console.log('✅ User interaction detected on login');
    }
    
    document.addEventListener('click', function initAudioOnFirstClick() {
        if (!userInteracted) {
            initAudioContext();
            userInteracted = true;
            console.log('✅ User interaction detected on first click');
        }
        document.removeEventListener('click', initAudioOnFirstClick);
    }, { once: true });
    
    document.addEventListener('touchstart', function initAudioOnFirstTouch() {
        if (!userInteracted) {
            initAudioContext();
            userInteracted = true;
            console.log('✅ User interaction detected on first touch');
        }
        document.removeEventListener('touchstart', initAudioOnFirstTouch);
    }, { once: true });
}

let walletButtonTimer = null;

function showWalletButtonTemporarily() {
    const container = document.getElementById('moneyButtonsContainer');
    if (!container) return;
    
    if (walletButtonTimer) {
        clearTimeout(walletButtonTimer);
    }
    
    container.style.display = 'block';
    
    walletButtonTimer = setTimeout(() => {
        container.style.display = 'none';
    }, 5000);
}

function openWalletModal() {
    if (!currentUser) return;
    
    const modal = document.getElementById('walletModal');
    const walletBalance = document.getElementById('walletBalance');
    
    if (walletBalance) {
        walletBalance.textContent = currentUser.balance.toLocaleString() + ' VNĐ';
    }
    
    modal.style.display = 'flex';
    hideWalletForms();
}

function closeWalletModal() {
    const modal = document.getElementById('walletModal');
    modal.style.display = 'none';
    hideWalletForms();
}

function toggleMoneyMenu() {
    const menu = document.createElement('div');
    menu.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: linear-gradient(135deg, #ffffff 0%, #f3f4f6 100%);
        padding: 20px;
        border-radius: 15px;
        box-shadow: 0 10px 40px rgba(0,0,0,0.3);
        z-index: 10000;
        display: flex;
        flex-direction: column;
        gap: 15px;
        min-width: 280px;
    `;
    
    menu.innerHTML = `
        <h3 style="color: #667eea; margin: 0; text-align: center; font-size: 18px;">💰 Giao Dịch</h3>
        <button onclick="showDepositForm(); this.parentElement.remove();" style="padding: 15px; background: linear-gradient(135deg, #4CAF50 0%, #45a049 100%); color: white; border: none; border-radius: 8px; font-weight: bold; cursor: pointer; font-size: 16px;">💵 Nạp Tiền</button>
        <button onclick="showWithdrawForm(); this.parentElement.remove();" style="padding: 15px; background: linear-gradient(135deg, #FF9800 0%, #F57C00 100%); color: white; border: none; border-radius: 8px; font-weight: bold; cursor: pointer; font-size: 16px;">💸 Rút Tiền</button>
        <button onclick="this.parentElement.remove();" style="padding: 12px; background: #666; color: white; border: none; border-radius: 8px; font-weight: bold; cursor: pointer; font-size: 14px;">❌ Đóng</button>
    `;
    
    document.body.appendChild(menu);
}

function showDepositForm() {
    window.location.href = '/deposit';
}

function showWithdrawForm() {
    window.location.href = '/withdraw';
}

function hideWalletForms() {
    document.getElementById('walletFormContainer').style.display = 'none';
    document.getElementById('depositForm').style.display = 'none';
    document.getElementById('withdrawForm').style.display = 'none';
    document.getElementById('depositAmount').value = '';
    document.getElementById('withdrawAmount').value = '';
}

function confirmDeposit() {
    const amount = parseInt(document.getElementById('depositAmount').value);
    
    if (!amount || amount <= 0) {
        showAutoNotification('❌ Vui lòng nhập số tiền hợp lệ!');
        return;
    }
    
    showAutoNotification(`💵 Yêu cầu nạp ${amount.toLocaleString()} VNĐ đã được gửi!`);
    closeWalletModal();
}

function confirmWithdraw() {
    const amount = parseInt(document.getElementById('withdrawAmount').value);
    
    if (!amount || amount <= 0) {
        showAutoNotification('❌ Vui lòng nhập số tiền hợp lệ!');
        return;
    }
    
    if (amount > currentUser.balance) {
        showAutoNotification('❌ Số dư không đủ để rút!');
        return;
    }
    
    showAutoNotification(`💸 Yêu cầu rút ${amount.toLocaleString()} VNĐ đã được gửi!`);
    closeWalletModal();
}

window.openWalletModal = openWalletModal;
window.closeWalletModal = closeWalletModal;
window.showDepositForm = showDepositForm;
window.showWithdrawForm = showWithdrawForm;
window.hideWalletForms = hideWalletForms;
window.confirmDeposit = confirmDeposit;
window.confirmWithdraw = confirmWithdraw;

function openSettingsPassword() {
    document.getElementById('settingsPasswordModal').style.display = 'flex';
    document.getElementById('settingsPassword').value = '';
    document.getElementById('passwordError').style.display = 'none';
}

function closeSettingsPassword() {
    document.getElementById('settingsPasswordModal').style.display = 'none';
}

function checkSettingsPassword() {
    const password = document.getElementById('settingsPassword').value;
    
    if (password === '87654321') {
        closeSettingsPassword();
        openSettings();
    } else {
        document.getElementById('passwordError').style.display = 'block';
        playSound('error');
    }
}

function openSettings() {
    document.getElementById('settingsModal').style.display = 'flex';
    
    const audioEnabled = localStorage.getItem('autoPlayAudio') === 'true';
    document.getElementById('audioToggle').checked = audioEnabled;
    
    const audioName = localStorage.getItem('customAudioName');
    const fileNameDisplay = document.getElementById('audioFileName');
    if (audioName && fileNameDisplay) {
        fileNameDisplay.textContent = `✅ Đã lưu: ${audioName}`;
        fileNameDisplay.style.display = 'block';
    }
    
    const audioFileInput = document.getElementById('audioFileInput');
    if (audioFileInput) {
        audioFileInput.addEventListener('change', handleAudioFileUpload);
    }
}

function closeSettings() {
    document.getElementById('settingsModal').style.display = 'none';
}

function toggleAudioSetting() {
    const isEnabled = document.getElementById('audioToggle').checked;
    localStorage.setItem('autoPlayAudio', isEnabled.toString());
    
    if (isEnabled) {
        enableVideoAudio();
    } else {
        disableVideoAudio();
    }
}

function enableVideoAudio() {
    localStorage.setItem('autoPlayAudio', 'true');
    updateMuteButton(false);
    if (isVideoActive) {
        playCustomAudio();
    }
}

function disableVideoAudio() {
    localStorage.setItem('autoPlayAudio', 'false');
    updateMuteButton(true);
    stopCustomAudio();
}

function toggleVideoMute() {
    const currentState = localStorage.getItem('autoPlayAudio') === 'true';
    const newState = !currentState;
    
    localStorage.setItem('autoPlayAudio', newState.toString());
    updateMuteButton(!newState);
    
    const audioPlayer = document.getElementById('customAudioPlayer');
    
    if (newState) {
        // ✅ BẬT LẠI ÂM THANH - YÊU CẦU ĐỒNG BỘ THỜI GIAN HIỆN TẠI TỪ ADMIN
        console.log('🔊 Bật lại âm thanh - Yêu cầu đồng bộ thời gian video từ Admin...');
        
        // Gửi yêu cầu lấy thời gian hiện tại của video
        socket.emit('requestVideoTimeSync');
        
        // Nếu có videoAudioElement, phát ngay (sẽ được sync sau)
        if (videoAudioElement && videoAudioElement.paused) {
            videoAudioElement.play().catch(err => console.log('Cannot play video audio:', err));
        } else if (isVideoActive && audioPlayer && audioPlayer.paused) {
            playCustomAudio();
        }
    } else {
        // ⏸️ TẮT ÂM THANH - GIỮ NGUYÊN VỊ TRÍ (không reset về 0)
        if (videoAudioElement && !videoAudioElement.paused) {
            console.log('🔇 Tắt âm thanh video tại vị trí:', videoAudioElement.currentTime);
            stopVideoFileAudio();
        }
        if (audioPlayer && !audioPlayer.paused) {
            stopCustomAudio();
        }
    }
}

function updateMuteButton(isMuted) {
    const muteBtn = document.getElementById('videoMuteBtn');
    if (muteBtn) {
        muteBtn.textContent = isMuted ? '🔇' : '🔊';
    }
}

function initAudioSettings() {
    // ✅ NẾU CHƯA CÓ SETTING - MẶC ĐỊNH BẬT ÂM THANH
    let autoPlayAudio = localStorage.getItem('autoPlayAudio');
    if (autoPlayAudio === null) {
        localStorage.setItem('autoPlayAudio', 'true');
        autoPlayAudio = 'true';
        console.log('🎵 Lần đầu khởi tạo - MẶC ĐỊNH BẬT ÂM THANH');
    }
    
    autoPlayAudio = autoPlayAudio === 'true';
    
    if (autoPlayAudio) {
        console.log('🔊 Cài đặt âm thanh tự động: BẬT');
        updateMuteButton(false);
    } else {
        console.log('🔇 Cài đặt âm thanh tự động: TẮT');
        updateMuteButton(true);
    }
}

function handleAudioFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    if (!file.type.startsWith('audio/')) {
        showAutoNotification('❌ Vui lòng chọn file âm thanh hợp lệ');
        return;
    }
    
    const maxSize = 50 * 1024 * 1024;
    if (file.size > maxSize) {
        showAutoNotification('❌ File quá lớn! Tối đa 50MB');
        return;
    }
    
    const reader = new FileReader();
    reader.onload = function(e) {
        const audioData = e.target.result;
        localStorage.setItem('customAudio', audioData);
        localStorage.setItem('customAudioName', file.name);
        
        const fileNameDisplay = document.getElementById('audioFileName');
        if (fileNameDisplay) {
            fileNameDisplay.textContent = `✅ Đã lưu: ${file.name}`;
            fileNameDisplay.style.display = 'block';
        }
        
        showAutoNotification(`✅ Đã tải âm thanh: ${file.name}`);
        console.log('🎵 Đã lưu file âm thanh:', file.name);
    };
    
    reader.onerror = function() {
        showAutoNotification('❌ Lỗi khi đọc file');
    };
    
    reader.readAsDataURL(file);
}

function playCustomAudio() {
    const audioEnabled = localStorage.getItem('autoPlayAudio') === 'true';
    if (!audioEnabled) {
        console.log('🔇 Âm thanh tắt, không phát');
        return;
    }
    
    const customAudio = localStorage.getItem('customAudio');
    const audioName = localStorage.getItem('customAudioName');
    
    if (!customAudio) {
        console.log('🎵 Chưa có file âm thanh tùy chỉnh');
        return;
    }
    
    const audioPlayer = document.getElementById('customAudioPlayer');
    if (!audioPlayer) {
        console.error('❌ Không tìm thấy audio player');
        return;
    }
    
    audioPlayer.src = customAudio;
    audioPlayer.loop = true;
    
    audioPlayer.play().then(() => {
        console.log('🔊 Đang phát âm thanh:', audioName);
    }).catch(err => {
        console.log('❌ Lỗi khi phát âm thanh:', err);
    });
}

function stopCustomAudio() {
    const audioPlayer = document.getElementById('customAudioPlayer');
    if (audioPlayer) {
        audioPlayer.pause();
        // ❌ KHÔNG RESET currentTime - giữ nguyên vị trí
        console.log('⏸️ Đã tạm dừng âm thanh (keeping currentTime)');
    }
}

function toggleBox5Color() {
    const box4 = document.getElementById('box4');
    if (box4) {
        box4.classList.toggle('active');
    }
}

let currentVideoSource = null;

function selectVideoSource(source) {
    const boxC3 = document.getElementById('boxC3');
    const boxC3_1 = document.getElementById('boxC3_1');
    const boxC5 = document.getElementById('boxC5');
    
    if (source === 'C5') {
        boxC5.classList.add('active');
        boxC3.classList.remove('active');
        boxC3_1.classList.remove('active');
        currentVideoSource = 'video1';
        console.log('🎥 Người chơi yêu cầu phát Video 1 (C5)');
        
        if (socket) {
            socket.emit('playerRequestVideo', { videoIndex: 0, buttonName: 'C5' });
            console.log('📤 Đã gửi lệnh phát Video 1 cho admin');
        }
    } else if (source === 'C3') {
        boxC3.classList.add('active');
        boxC3_1.classList.remove('active');
        boxC5.classList.remove('active');
        currentVideoSource = 'video2';
        console.log('🎥 Người chơi yêu cầu phát Video 2 (C3)');
        
        if (socket) {
            socket.emit('playerRequestVideo', { videoIndex: 1, buttonName: 'C3' });
            console.log('📤 Đã gửi lệnh phát Video 2 cho admin');
        }
    } else if (source === 'C3-1') {
        boxC3_1.classList.add('active');
        boxC3.classList.remove('active');
        boxC5.classList.remove('active');
        currentVideoSource = 'video3';
        console.log('🎥 Người chơi yêu cầu phát Video 3 (C3-1)');
        
        if (socket) {
            socket.emit('playerRequestVideo', { videoIndex: 2, buttonName: 'C3-1' });
            console.log('📤 Đã gửi lệnh phát Video 3 cho admin');
        }
    }
}

window.openSettingsPassword = openSettingsPassword;
window.closeSettingsPassword = closeSettingsPassword;
window.checkSettingsPassword = checkSettingsPassword;
window.closeSettings = closeSettings;
window.toggleAudioSetting = toggleAudioSetting;
window.toggleVideoMute = toggleVideoMute;
window.toggleBox5Color = toggleBox5Color;
window.selectVideoSource = selectVideoSource;

window.addEventListener('DOMContentLoaded', () => {
    loadPlayerInfo();
});
