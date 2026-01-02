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

function loadWithdrawConfig() {
    fetch('/api/payment-config')
        .then(res => res.json())
        .then(data => {
            if (data.success && data.config && data.config.withdraw) {
                const config = data.config.withdraw;
                
                if (config.notice) {
                    document.getElementById('noticeText').textContent = config.notice;
                    document.getElementById('noticeBox').style.display = 'block';
                }
            }
        })
        .catch(err => console.error('Error loading withdraw config:', err));
}

function loadUserInfo() {
    authFetch('/api/me')
        .then(res => res.json())
        .then(data => {
            if (data.success && data.user) {
                currentUser = data.user;
                document.getElementById('currentBalance').textContent = currentUser.balance.toLocaleString() + ' VND';
            }
        })
        .catch(err => {
            console.error('Error loading user info:', err);
            alert('Lỗi khi tải thông tin người dùng');
        });
}

function submitWithdrawRequest() {
    const amount = parseInt(document.getElementById('withdrawAmount').value);
    const bankName = document.getElementById('bankName').value.trim();
    const accountNumber = document.getElementById('accountNumber').value.trim();
    const accountName = document.getElementById('accountName').value.trim().toUpperCase();
    
    if (!amount || amount < 10000) {
        alert('Số tiền rút tối thiểu là 10,000 VND');
        return;
    }
    
    if (!currentUser || currentUser.balance < amount) {
        alert('Số dư không đủ để rút tiền!');
        return;
    }
    
    if (!bankName) {
        alert('Vui lòng chọn ngân hàng');
        return;
    }
    
    if (!accountNumber) {
        alert('Vui lòng nhập số tài khoản');
        return;
    }
    
    if (!accountName) {
        alert('Vui lòng nhập tên chủ tài khoản');
        return;
    }
    
    const confirmMsg = `Xác nhận rút tiền:\n\nSố tiền: ${amount.toLocaleString()} VND\nNgân hàng: ${bankName}\nSố TK: ${accountNumber}\nChủ TK: ${accountName}\n\nBạn có chắc chắn?`;
    
    if (!confirm(confirmMsg)) {
        return;
    }
    
    authFetch('/api/withdraw-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, bankName, accountNumber, accountName })
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                alert('✅ Đã gửi yêu cầu rút tiền thành công!\n\nVui lòng chờ Admin xử lý.');
                document.getElementById('withdrawAmount').value = '';
                document.getElementById('bankName').value = '';
                document.getElementById('accountNumber').value = '';
                document.getElementById('accountName').value = '';
                loadUserInfo();
            } else {
                alert('❌ Lỗi: ' + (data.message || 'Không thể gửi yêu cầu'));
            }
        })
        .catch(err => {
            console.error('Error submitting withdraw request:', err);
            alert('❌ Lỗi khi gửi yêu cầu rút tiền');
        });
}

function goBack() {
    window.location.href = '/player';
}

window.addEventListener('DOMContentLoaded', () => {
    const sessionId = localStorage.getItem('sessionId');
    if (!sessionId) {
        alert('Vui lòng đăng nhập để sử dụng chức năng rút tiền');
        window.location.href = '/player';
        return;
    }
    
    loadWithdrawConfig();
    loadUserInfo();
});
