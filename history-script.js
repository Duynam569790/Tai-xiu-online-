let sessionId = localStorage.getItem('sessionId') || localStorage.getItem('player_history_session_id');
let currentUserId = localStorage.getItem('userId') || localStorage.getItem('player_history_user_id');

function createSmallDiceHTML(number) {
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
  
  return `
    <div style="
      width: 30px;
      height: 30px;
      background: linear-gradient(145deg, #f5fafb, #e8f4f8, #ddeef3);
      border: 1px solid rgba(200, 230, 240, 0.6);
      border-radius: 5px;
      box-shadow: 
        0 3px 0 #c8dde5,
        0 4px 8px rgba(0,0,0,0.2),
        inset 0 2px 4px rgba(255,255,255,0.9),
        inset 0 -2px 4px rgba(0,0,0,0.08),
        0 0 10px rgba(200, 230, 240, 0.4);
      display: inline-grid;
      grid-template: repeat(3, 1fr) / repeat(3, 1fr);
      padding: 4px;
      gap: 2px;
      transform: translateY(-1px);
      vertical-align: middle;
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
          width: 5px;
          height: 5px;
          background: ${dotColor};
          border-radius: 50%;
          margin: auto;
          box-shadow: 0 1px 2px rgba(0,0,0,0.3);
        "></div>`;
      }).join('')}
    </div>
  `;
}

async function login(username, password) {
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const data = await response.json();
    
    if (data.success && data.user.role === 'player') {
      sessionId = data.sessionId;
      currentUserId = data.user.id;
      localStorage.setItem('sessionId', sessionId);
      localStorage.setItem('userId', currentUserId);
      localStorage.setItem('player_history_session_id', sessionId);
      localStorage.setItem('player_history_user_id', currentUserId);
      showMainContainer();
      await loadHistory();
      return { success: true };
    } else {
      return { success: false, message: 'Chỉ người chơi mới có quyền truy cập trang này' };
    }
  } catch (error) {
    console.error('Lỗi đăng nhập:', error);
    return { success: false, message: 'Lỗi kết nối đến server' };
  }
}

function logout() {
  localStorage.removeItem('sessionId');
  localStorage.removeItem('userId');
  localStorage.removeItem('player_history_session_id');
  localStorage.removeItem('player_history_user_id');
  sessionId = null;
  currentUserId = null;
  showLoginContainer();
}

function showLoginContainer() {
  document.getElementById('login-container').style.display = 'flex';
  document.getElementById('main-container').style.display = 'none';
}

function showMainContainer() {
  document.getElementById('login-container').style.display = 'none';
  document.getElementById('main-container').style.display = 'block';
}

async function checkAuth() {
  if (!sessionId || !currentUserId) {
    showLoginContainer();
    return false;
  }

  try {
    const response = await fetch(`/api/bets/${currentUserId}`, {
      headers: { 'X-Session-Id': sessionId }
    });

    if (response.ok) {
      showMainContainer();
      return true;
    } else {
      logout();
      return false;
    }
  } catch (error) {
    logout();
    return false;
  }
}

async function loadHistory() {
  try {
    if (!currentUserId) {
      throw new Error('Chưa đăng nhập');
    }
    
    console.log('📊 Đang tải lịch sử cược cho user:', currentUserId);
    
    const response = await fetch(`/api/bets/${currentUserId}`, {
      headers: { 'X-Session-Id': sessionId }
    });

    if (!response.ok) {
      throw new Error('Không thể tải lịch sử cược');
    }

    const data = await response.json();
    console.log('📊 Đã nhận dữ liệu lịch sử:', data.bets.length, 'cược');
    
    if (data.success) {
      const playerBets = data.bets.filter(b => b.result && b.status !== 'cancelled');
      console.log('📊 Hiển thị', playerBets.length, 'cược đã hoàn thành');
      displayHistory(playerBets);
    }
  } catch (error) {
    console.error('Lỗi:', error);
    document.getElementById('history-content').innerHTML = `
      <div style="text-align: center; padding: 40px; color: #f44336;">
        ❌ ${error.message}
      </div>
    `;
  }
}

let currentPage = 1;
const roundsPerPage = 20; // Hiển thị 20 ván mỗi trang
let allRounds = [];

function displayHistory(playerBets) {
  const container = document.getElementById('history-content');
  
  if (playerBets.length === 0) {
    container.innerHTML = '<p style="color: #fff; text-align: center; padding: 20px; font-size: 18px;">Bạn chưa có lịch sử cược nào</p>';
    return;
  }

  // Nhóm các cược theo ván (roundId)
  const roundMap = new Map();

  playerBets.forEach(bet => {
    const roundId = bet.roundId || `legacy_${bet.timestamp.substring(0, 19)}`;
    if (!roundMap.has(roundId)) {
      roundMap.set(roundId, []);
    }
    roundMap.get(roundId).push(bet);
  });

  // Chuyển map thành array và sắp xếp theo timestamp mới nhất
  allRounds = [];
  roundMap.forEach((bets, roundId) => {
    allRounds.push({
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

  // Sắp xếp theo timestamp - VÁN MỚI NHẤT LÊN ĐẦU TRANG 1
  allRounds.sort((a, b) => {
    const aTime = new Date(a.timestamp).getTime();
    const bTime = new Date(b.timestamp).getTime();
    return bTime - aTime; // MỚI NHẤT LÊN ĐẦU: bTime lớn hơn thì b lên trước
  });

  // Reset về trang 1 và hiển thị
  currentPage = 1;
  renderPage();

}

function renderPage() {
  const container = document.getElementById('history-content');
  container.innerHTML = '';
  
  // Scroll lên đầu trang để thấy ván mới nhất
  window.scrollTo(0, 0);

  const totalPages = Math.ceil(allRounds.length / roundsPerPage);
  const startIndex = (currentPage - 1) * roundsPerPage;
  const endIndex = startIndex + roundsPerPage;
  const roundsToShow = allRounds.slice(startIndex, endIndex);

  // Hiển thị thông tin tổng quan
  const summaryDiv = document.createElement('div');
  summaryDiv.style.cssText = `
    background: rgba(255, 215, 0, 0.1);
    padding: 15px;
    border-radius: 10px;
    margin-bottom: 20px;
    text-align: center;
    border: 2px solid #ffd700;
  `;
  summaryDiv.innerHTML = `
    <div style="color: #ffd700; font-size: 18px; font-weight: bold; margin-bottom: 5px;">
      📊 TỔNG QUAN LỊCH SỬ
    </div>
    <div style="color: #fff; font-size: 14px;">
      Tổng số ván: <strong style="color: #ffd700;">${allRounds.length}</strong> ván
    </div>
    <div style="color: #fff; font-size: 14px; margin-top: 5px;">
      Đang xem trang: <strong style="color: #ffd700;">${currentPage}/${totalPages}</strong>
      (Ván ${startIndex + 1} - ${Math.min(endIndex, allRounds.length)})
    </div>
  `;
  container.appendChild(summaryDiv);

  // Bảng tỷ lệ
  const numberOdds = {
    4: 30, 5: 18, 6: 14, 7: 12, 8: 8, 9: 6, 10: 6,
    11: 6, 12: 6, 13: 8, 14: 12, 15: 14, 16: 18, 17: 30
  };

  // Hiển thị từng ván của trang hiện tại
  roundsToShow.forEach((round, index) => {
    const globalIndex = startIndex + index;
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
      
      if (bet.isRefund) {
        // Bảo: Không tính vào thắng hoặc thua, chỉ hoàn tiền
        // Không làm gì cả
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
    
    // Tạo thống kê tổng hợp
    let statsHTML = '';
    Object.keys(betStats).forEach(betType => {
      const stat = betStats[betType];
      let displayName = betType;
      
      if (betType === 'Tài') {
        displayName = '📈 Tài';
      } else if (betType === 'Xỉu') {
        displayName = '📉 Xỉu';
      } else if (betType === 'Chẵn') {
        displayName = '⚪ Chẵn';
      } else if (betType === 'Lẻ') {
        displayName = '⚫ Lẻ';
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
    
    // Tạo danh sách chi tiết cược - Nhóm các cược giống nhau lại
    const betDetailsMap = {};
    
    round.bets.forEach(bet => {
      let winLoseAmount = 0;
      let displayText = '';
      let color = '';
      let status = '';
      
      if (bet.isRefund) {
        winLoseAmount = bet.amount;
        displayText = `Hoàn tiền`;
        color = '#fbbf24';
        status = 'refund';
      } else if (bet.won) {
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
        displayText = `Thắng`;
        color = '#ef4444';
        status = 'win';
      } else {
        winLoseAmount = bet.amount;
        displayText = `Thua`;
        color = '#047857';
        status = 'lose';
      }
      
      let betTypeName = bet.type;
      const diceIcons = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
      
      if (bet.type.startsWith('triple')) {
        const tripleNum = bet.type.replace('triple', '');
        betTypeName = `🎰 Bảo ${tripleNum}${tripleNum}${tripleNum}`;
      } else if (bet.type.startsWith('dice')) {
        const diceNum = bet.type.replace('dice', '');
        const diceIcon = diceIcons[diceNum] || `🎲${diceNum}`;
        
        if (bet.won && bet.diceMultiplier) {
          betTypeName = `${diceIcon} Mặt ${diceNum} (x${bet.diceMultiplier})`;
        } else {
          betTypeName = `${diceIcon} Mặt ${diceNum}`;
        }
      }
      
      const key = `${betTypeName}|${bet.amount}|${status}`;
      
      if (!betDetailsMap[key]) {
        betDetailsMap[key] = {
          betTypeName,
          amount: bet.amount,
          status,
          displayText,
          color,
          winLoseAmount,
          count: 0,
          totalWinLose: 0
        };
      }
      
      betDetailsMap[key].count++;
      betDetailsMap[key].totalWinLose += winLoseAmount;
    });
    
    let betDetails = '';
    Object.values(betDetailsMap).forEach(detail => {
      const countText = detail.count > 1 ? ` (${detail.count} lần)` : '';
      const prefix = detail.status === 'lose' ? '-' : '+';
      
      betDetails += `<div style="margin: 3px 0; padding-left: 10px; color: #fff !important;">
        • ${detail.betTypeName} - Đặt ${detail.amount.toLocaleString()} VNĐ${countText}: <span style="color: ${detail.color}; font-weight: bold;">${detail.displayText} ${prefix}${detail.totalWinLose.toLocaleString()} VNĐ</span>
      </div>`;
    });
    
    // Kiểm tra xem có cược hoàn tiền không
    const hasRefunds = round.bets.some(bet => bet.isRefund);
    const totalRefundAmount = round.bets.filter(bet => bet.isRefund).reduce((sum, bet) => sum + bet.amount, 0);
    
    // Phân loại ván: Thắng, Thua, hoặc Hoàn tiền (neutral)
    let roundStatus, roundColor, roundBgColor, roundBorderColor, roundStatusText;
    
    if (netProfit > 0) {
      // Thắng
      roundStatus = 'win';
      roundColor = '#ef4444';
      roundBgColor = 'rgba(239, 68, 68, 0.2)';
      roundBorderColor = '#ef4444';
      roundStatusText = '✅ THẮNG';
    } else if (netProfit < 0) {
      // Thua
      roundStatus = 'lose';
      roundColor = '#047857';
      roundBgColor = 'rgba(4, 120, 87, 0.2)';
      roundBorderColor = '#047857';
      roundStatusText = '❌ THUA';
    } else if (hasRefunds) {
      // Hoàn tiền (không thắng không thua)
      roundStatus = 'refund';
      roundColor = '#fbbf24';
      roundBgColor = 'rgba(251, 191, 36, 0.2)';
      roundBorderColor = '#fbbf24';
      roundStatusText = '⚖️ HOÀN TIỀN';
    } else {
      // Hòa (0đ, không có refund)
      roundStatus = 'draw';
      roundColor = '#888';
      roundBgColor = 'rgba(136, 136, 136, 0.2)';
      roundBorderColor = '#888';
      roundStatusText = '⚖️ HÒA';
    }
    
    const resultType = round.resultNumber >= 3 && round.resultNumber <= 10 ? 'Xỉu' : 'Tài';
    
    div.className = `history-item ${roundStatus}`;
    div.style.cssText = `
      background: #1a1a1a;
      border: 3px solid ${roundBorderColor};
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 10px;
    `;
    
    const displayRoundId = round.roundId || `Ván ${allRounds.length - globalIndex}`;
    
    div.innerHTML = `
      <div style="font-weight: bold; font-size: 18px; margin-bottom: 8px; color: ${roundColor} !important;">
        🎲 ${displayRoundId} - ${roundStatusText}
      </div>
      <div style="background: rgba(0,0,0,0.5); padding: 8px; border-radius: 5px; margin-bottom: 8px; color: #fff !important;">
        <div style="font-weight: bold; margin-bottom: 5px; color: #fff !important;">📊 Thống kê cược:</div>
        ${statsHTML}
        <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.3);">
          <div style="font-weight: bold; margin-bottom: 5px; color: #fff !important;">Chi tiết từng cược:</div>
          ${betDetails}
        </div>
        <div style="margin-top: 5px; padding-top: 5px; border-top: 1px solid rgba(255,255,255,0.2); color: #fff !important;">
          <strong style="color: #fff !important;">Tổng cược:</strong> ${totalBet.toLocaleString()} VNĐ
        </div>
        ${hasRefunds ? `<div style="color: #fbbf24 !important;">
          <strong>Hoàn tiền:</strong> ${totalRefundAmount.toLocaleString()} VNĐ
        </div>` : ''}
      </div>
      <div style="background: rgba(0,0,0,0.5); padding: 8px; border-radius: 5px; margin-bottom: 8px; color: #fff !important;">
        <div style="color: #fff !important;"><strong style="color: #fff !important;">Kết quả:</strong> ${resultType} (${round.resultNumber} điểm)</div>
        ${round.dice1 && round.dice2 && round.dice3 ? `
        <div style="display: flex; gap: 5px; justify-content: center; align-items: center; margin-top: 8px;">
          ${createSmallDiceHTML(round.dice1)}
          ${createSmallDiceHTML(round.dice2)}
          ${createSmallDiceHTML(round.dice3)}
        </div>
        ` : ''}
      </div>
      <div style="background: ${roundBgColor}; padding: 12px; border-radius: 5px; border: 2px solid ${roundBorderColor};">
        <div style="color: ${roundColor} !important; font-weight: bold; font-size: 20px; text-align: center;">
          ${roundStatusText}: ${netProfit > 0 ? '+' : (netProfit < 0 ? '-' : '')}${Math.abs(netProfit).toLocaleString()} VNĐ
        </div>
      </div>
      <div style="color: #888 !important; font-size: 12px; margin-top: 8px; text-align: right;">
        ${new Date(round.timestamp).toLocaleString('vi-VN')}
      </div>
    `;
    container.appendChild(div);
  });

  // Thêm nút phân trang
  if (totalPages > 1) {
    const paginationDiv = document.createElement('div');
    paginationDiv.style.cssText = `
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 10px;
      margin-top: 20px;
      padding: 20px;
    `;

    const prevBtn = document.createElement('button');
    prevBtn.textContent = '⬅️ Trang trước';
    prevBtn.disabled = currentPage === 1;
    prevBtn.style.cssText = `
      padding: 10px 20px;
      background: ${currentPage === 1 ? '#555' : '#4CAF50'};
      color: white;
      border: none;
      border-radius: 8px;
      cursor: ${currentPage === 1 ? 'not-allowed' : 'pointer'};
      font-size: 14px;
      font-weight: bold;
    `;
    prevBtn.onclick = () => {
      if (currentPage > 1) {
        currentPage--;
        renderPage();
        window.scrollTo(0, 0);
      }
    };

    const pageInfo = document.createElement('div');
    pageInfo.style.cssText = 'color: #ffd700; font-weight: bold; font-size: 16px;';
    pageInfo.textContent = `${currentPage} / ${totalPages}`;

    const nextBtn = document.createElement('button');
    nextBtn.textContent = 'Trang sau ➡️';
    nextBtn.disabled = currentPage === totalPages;
    nextBtn.style.cssText = `
      padding: 10px 20px;
      background: ${currentPage === totalPages ? '#555' : '#4CAF50'};
      color: white;
      border: none;
      border-radius: 8px;
      cursor: ${currentPage === totalPages ? 'not-allowed' : 'pointer'};
      font-size: 14px;
      font-weight: bold;
    `;
    nextBtn.onclick = () => {
      if (currentPage < totalPages) {
        currentPage++;
        renderPage();
        window.scrollTo(0, 0);
      }
    };

    paginationDiv.appendChild(prevBtn);
    paginationDiv.appendChild(pageInfo);
    paginationDiv.appendChild(nextBtn);
    container.appendChild(paginationDiv);
  }
}

// Event listeners
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;
  const errorDiv = document.getElementById('login-error');

  const result = await login(username, password);
  if (!result.success) {
    errorDiv.textContent = result.message;
  }
});

document.getElementById('logout-btn').addEventListener('click', logout);

// Khởi tạo socket connection để nhận cập nhật real-time
const socket = io();

// Lắng nghe kết quả ván mới để tự động cập nhật lịch sử
socket.on('gameResult', (data) => {
  console.log('📊 Nhận kết quả mới, đang cập nhật lịch sử...', data);
  
  // Chỉ cập nhật nếu người dùng đã đăng nhập
  if (sessionId && currentUserId) {
    setTimeout(() => {
      // Reset về trang 1 để thấy ván mới nhất
      currentPage = 1;
      loadHistory();
      // Scroll lên đầu trang để thấy ván mới
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 1000); // Chờ 1 giây cho server lưu dữ liệu
  }
});

// Lắng nghe cập nhật số dư
socket.on('balanceUpdate', (data) => {
  console.log('💰 Cập nhật số dư:', data);
  
  // Chỉ cập nhật nếu người dùng đã đăng nhập
  if (sessionId && currentUserId) {
    setTimeout(() => {
      // Reset về trang 1 để thấy ván mới nhất
      currentPage = 1;
      loadHistory();
      // Scroll lên đầu trang để thấy ván mới
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 1000);
  }
});

// Check auth on load
(async function() {
  const isAuth = await checkAuth();
  if (isAuth) {
    await loadHistory();
  }
})();
