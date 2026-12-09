/**
 * chart-manager.js - Handles Chart.js instances for My Money
 * Keeps visualization focused on Cashflow Comparison & Cumulative Balance Trend.
 */

let comparisonChartInstance = null;
let trendChartInstance = null;

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/**
 * Check if dark mode is active on document
 */
function isDarkModeActive() {
  return document.documentElement.classList.contains('dark') || document.body.classList.contains('dark');
}

/**
 * Custom Currency Formatter for Chart.js Ticks (Compact on Mobile)
 */
const currencyTickFormatter = (value) => {
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  if (Math.abs(value) >= 1000000) {
    return (value / 1000000).toFixed(1).replace('.0', '') + (isMobile ? 'Jt' : ' Jt');
  } else if (Math.abs(value) >= 1000) {
    return (value / 1000).toFixed(0) + (isMobile ? 'rb' : ' Rb');
  }
  return value;
};

/**
 * Shared helper to aggregate transactions chronologically by YYYY-MM-DD
 */
function aggregateByDate(transactions) {
  const sorted = [...transactions].sort((a, b) => new Date(a.date) - new Date(b.date));
  const dateMap = {};

  sorted.forEach(t => {
    const d = t.date;
    if (!dateMap[d]) {
      dateMap[d] = { income: 0, expense: 0 };
    }
    if (t.type === 'income') {
      dateMap[d].income += t.amount;
    } else {
      dateMap[d].expense += t.amount;
    }
  });

  const dates = Object.keys(dateMap);
  const labels = dates.map(d => {
    const parts = d.split('-');
    if (parts.length !== 3) return d;
    return `${parseInt(parts[2], 10)} ${SHORT_MONTHS[parseInt(parts[1], 10) - 1] || ''}`;
  });

  return { dates, labels, dateMap };
}

/**
 * Shared scale styling options for compact mobile & crisp desktop charts
 */
function buildScaleOptions(isDark, isMobile, beginAtZero = true) {
  return {
    x: {
      grid: { display: false },
      border: { display: false },
      ticks: {
        color: isDark ? '#94A3B8' : '#64748B',
        font: { family: "'Plus Jakarta Sans', sans-serif", size: isMobile ? 9 : 11 },
        maxTicksLimit: isMobile ? 4 : 7,
        maxRotation: 0,
        autoSkip: true
      }
    },
    y: {
      beginAtZero,
      border: { display: false },
      grid: {
        color: isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(203, 213, 225, 0.5)',
        tickLength: 0
      },
      ticks: {
        color: isDark ? '#94A3B8' : '#64748B',
        font: { family: "'Plus Jakarta Sans', sans-serif", size: isMobile ? 9 : 11 },
        maxTicksLimit: isMobile ? 4 : 5,
        callback: currencyTickFormatter
      }
    }
  };
}

/**
 * Initialize or Update All Charts
 */
function updateAllCharts(transactions) {
  if (typeof Chart === 'undefined') return;
  const txList = transactions || (typeof getFilteredTransactions === 'function' ? getFilteredTransactions() : []);
  renderComparisonChart(txList);
  renderTrendChart(txList);
}

/**
 * 1. Perbandingan Pemasukan vs Pengeluaran (Bar Chart)
 */
function renderComparisonChart(transactions) {
  const canvas = document.getElementById('chartComparison');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const isDark = isDarkModeActive();
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;

  const { dates, labels, dateMap } = aggregateByDate(transactions);
  const incomeData = dates.map(d => dateMap[d].income);
  const expenseData = dates.map(d => dateMap[d].expense);
  const hasData = dates.length > 0;

  if (comparisonChartInstance) {
    comparisonChartInstance.destroy();
  }

  comparisonChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: hasData ? labels : ['Belum ada'],
      datasets: [
        {
          label: 'Masuk',
          data: hasData ? incomeData : [0],
          backgroundColor: 'rgba(16, 185, 129, 0.88)',
          borderRadius: 6,
          borderSkipped: false,
          barPercentage: 0.65,
          categoryPercentage: 0.65
        },
        {
          label: 'Keluar',
          data: hasData ? expenseData : [0],
          backgroundColor: 'rgba(244, 63, 94, 0.88)',
          borderRadius: 6,
          borderSkipped: false,
          barPercentage: 0.65,
          categoryPercentage: 0.65
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          align: 'start',
          labels: {
            usePointStyle: true,
            pointStyle: 'circle',
            boxWidth: isMobile ? 6 : 8,
            boxHeight: isMobile ? 6 : 8,
            padding: isMobile ? 8 : 12,
            color: isDark ? '#E2E8F0' : '#475569',
            font: { family: "'Plus Jakarta Sans', sans-serif", weight: '600', size: isMobile ? 9.5 : 11 }
          }
        },
        tooltip: {
          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.9)',
          padding: 10,
          cornerRadius: 10,
          titleFont: { size: 11, weight: 'bold' },
          bodyFont: { size: 11 },
          callbacks: {
            label: (context) => ` ${context.dataset.label}: ${formatRupiah(context.raw)}`
          }
        }
      },
      scales: buildScaleOptions(isDark, isMobile, true)
    }
  });
}

/**
 * 2. Tren Akumulasi Saldo Berjalan (Line / Area Chart)
 */
function renderTrendChart(transactions) {
  const canvas = document.getElementById('chartTrend');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const isDark = isDarkModeActive();
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;

  const { dates, labels, dateMap } = aggregateByDate(transactions);
  let runningBalance = 0;
  const balanceData = dates.map(d => {
    runningBalance += dateMap[d].income - dateMap[d].expense;
    return runningBalance;
  });
  const hasData = dates.length > 0;

  if (trendChartInstance) {
    trendChartInstance.destroy();
  }

  const gradient = ctx.createLinearGradient(0, 0, 0, 240);
  gradient.addColorStop(0, isDark ? 'rgba(245, 158, 11, 0.30)' : 'rgba(245, 158, 11, 0.22)');
  gradient.addColorStop(1, 'rgba(245, 158, 11, 0.0)');

  trendChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: hasData ? labels : ['Belum ada'],
      datasets: [
        {
          label: 'Saldo',
          data: hasData ? balanceData : [0],
          fill: true,
          backgroundColor: gradient,
          borderColor: '#F59E0B',
          borderWidth: 2.5,
          tension: 0.35,
          pointBackgroundColor: '#F59E0B',
          pointBorderColor: isDark ? '#0F172A' : '#FFFFFF',
          pointBorderWidth: 2,
          pointRadius: isMobile ? 2.5 : 4,
          pointHoverRadius: isMobile ? 4 : 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.9)',
          padding: 10,
          cornerRadius: 10,
          titleFont: { size: 11, weight: 'bold' },
          bodyFont: { size: 11 },
          callbacks: {
            label: (context) => ` Saldo: ${formatRupiah(context.raw)}`
          }
        }
      },
      scales: buildScaleOptions(isDark, isMobile, false)
    }
  });
}

// Re-render charts cleanly when crossing mobile/desktop breakpoint on resize
if (typeof window !== 'undefined') {
  let resizeTimer = null;
  let lastMobileState = window.innerWidth < 640;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const nowMobile = window.innerWidth < 640;
      if (nowMobile !== lastMobileState) {
        lastMobileState = nowMobile;
        if (typeof updateAllCharts === 'function') {
          updateAllCharts();
        }
      }
    }, 150);
  });
}
