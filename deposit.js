let currentUser = null;

function getSession() {
    const sessionId = localStorage.getItem('sessionId');
    if (!sessionId) {
        alert('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        window.location.href = '/player';
        return null;
    }
    return sessionId;
}

function authFetch(url, options = {}) {
    const sessionId = getSession();
    if (!sessionId) {
        return Promise.reject('No session');
    }
    
    return fetch(url, {
        ...options,
        headers: {
            ...options.headers,
            'Authorization': `Bearer ${sessionId}`
        }
    });
}

function loadDepositConfig() {
    fetch('/api/payment-config')
        .then(res => res.json())
        .then(data => {
            if (data.success && data.config && data.config.deposit) {
                const config = data.config.deposit;
                
                if (config.qrCode) {
                    document.getElementById('qrImage').src = config.qrCode;
                    document.getElementById('qrSection').style.display = 'block';
                }
                
                if (config.bankName || config.accountNumber || config.accountName) {
                    document.getElementById('bankName').textContent = config.bankName || '---';
                    document.getElementById('accountNumber').textContent = config.accountNumber || '---';
                    document.getElementById('accountName').textContent = config.accountName || '---';
                    document.getElementById('bankInfo').style.display = 'block';
                }
                
                if (config.notice) {
                    document.getElementById('noticeText').textContent = config.notice;
                    document.getElementById('noticeBox').style.display = 'block';
                }
            }
        })
        .catch(err => console.error('Error loading deposit config:', err));
}

function loadUserInfo() {
    authFetch('/api/me')
        .then(res => res.json())
        .then(data => {
            if (data.success && data.user) {
                currentUser = data.user;
                if (currentUser.playerId) {
                    document.getElementById('displayPlayerId').textContent = currentUser.playerId;
                    document.getElementById('playerInfo').style.display = 'block';
                    
                    document.getElementById('transferNote').value = currentUser.playerId;
                }
            }
        })
        .catch(err => {
            console.error('Error loading user info:', err);
            alert('Lỗi khi tải thông tin người dùng');
        });
}

function submitDepositRequest() {
    const amount = parseInt(document.getElementById('depositAmount').value);
    const transferNote = document.getElementById('transferNote').value.trim();
    
    if (!amount || amount < 10000) {
        alert('Số tiền nạp tối thiểu là 10,000 VND');
        return;
    }
    
    if (!transferNote) {
        alert('Vui lòng nhập nội dung chuyển khoản');
        return;
    }
    
    authFetch('/api/deposit-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, transferNote })
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                alert('✅ Đã gửi yêu cầu nạp tiền thành công!\n\nVui lòng chuyển khoản và chờ Admin duyệt.');
                document.getElementById('depositAmount').value = '';
            } else {
                alert('❌ Lỗi: ' + (data.message || 'Không thể gửi yêu cầu'));
            }
        })
        .catch(err => {
            console.error('Error submitting deposit request:', err);
            alert('❌ Lỗi khi gửi yêu cầu nạp tiền');
        });
}

function goBack() {
    window.location.href = '/player';
}

window.addEventListener('DOMContentLoaded', () => {
    const sessionId = localStorage.getItem('sessionId');
    if (!sessionId) {
        alert('Vui lòng đăng nhập để sử dụng chức năng nạp tiền');
        window.location.href = '/player';
        return;
    }
    
    loadDepositConfig();
    loadUserInfo();
});
